// meta4Paquete.js — Controles que corren sobre el paquete de extracción de Meta4
//
// La lógica viene del script general de controles ADP, versión 3
// (`correr_controles_v3.py`, carpeta de Migraciones, fuera de este repo), que
// corrió en 13 clientes-empresa de Meta4 con noviembre 2026 y pasó por dos
// auditores. Ese script tiene dos mitades: una baja la base a CSV y la otra
// calcula sobre esos CSV. Acá vive la segunda mitad, reescrita en JS; la primera
// la hace el portero de extracciones y llega como el paquete. Ver
// specs/importador-paquete-meta4.md (§12: qué cambió con la v3).
//
// Controles: 01 Variación de netos, 02 Aportes con tope, 04 Sobregiros, 05
// Vacaciones, 06 Datos bancarios, 07 Dotación, 16 Vencimientos, 17 Netos
// imposibles y 18 Acumuladores negativos. Todo hallazgo sale "a revisar" (D3, con la excepción de D-177):
// el script deja una sugerencia y la pantalla la muestra al lado, pero no
// clasifica sola.
//
// Lo que un cliente liquida distinto de la norma es un parámetro del cliente
// (`meta4Parametros.js`): el control lo usa con `paquete.usarParam` y el
// resultado lo muestra como "específico del cliente", con su motivo.
//
// Cuando la v3 lee una tabla que el paquete del portero no trae, el control corre
// con lo que hay y lo dice en las notas del resultado (como el script cuando
// corre "con el criterio anterior").
//
// Reglas del repo que valen acá igual que en el resto:
//   · El acumulado largo trae UNA FILA POR PAGO, IMPUTACIÓN Y COLUMNA: todo se
//     suma por legajo y mes de pago, nunca se pisa (consolidación por legajo).
//     Una liquidación final pagada después de la baja sigue entrando.
//   · La clave de legajo es la del cliente (`makeLegajoKey`, D-038).
//   · Un concepto que la base no tiene no se completa con cero: el control sale
//     "no corrió" con el motivo.

import { makeLegajoKey } from '../utils/legajo.js';
import { legajosDeFilas } from './consolidate.js';
import { armarRecibo, familiaDeDescuento, fraseDeRecibo, leerRecibo, resumenDeRecibo } from './reciboNetos.js';
import { CAMPOS_FICHA, textoDeLegajo } from './datosDelLegajo.js';
import { cambiosDeFicha } from './cambiosDeFicha.js';
import { CASO_ALTA_SIN_LIQUIDAR, FALTAN_CONTRATOS } from './aceptados.js';
import { fechaPaquete, acumularFilas, numPaquete, columnasFaltantes, vinoVacia } from '../parsers/meta4PaqueteParser.js';
import { PARAM_DEFS, resolverParametros, usarParametro, parametrosDistintos, textoValor, textoAplica } from './meta4Parametros.js';
import { NECESIDADES_FISCAL, ARCHIVOS_FISCAL, motivosCortadas, encabezadosCsv, sacYaTomado, semestreDe, inicioSemestre } from './meta4PaqueteFiscal.js';
import { esPaseEntreSociedades, legajosDudosos, textoVariasSociedades, MAX_LEGAJOS_AVISO } from './meta4PaqueteSociedades.js';
import {
  NECESIDADES_ENTREGABLES, TITULOS_ENTREGABLES, COLUMNAS_ENTREGABLES,
  calcularNovedades, calcularForzados, calcularDesglosada,
} from './meta4PaqueteEntregables.js';
import { COLUMNAS_CARGADO, calcularNovedadesAxton, calcularFijosAxton, calcularAsientoAxton } from './axtonCargado.js';
import {
  NECESIDADES_CONTRIBUCIONES, TITULOS_CONTRIBUCIONES, COLUMNAS_CONTRIBUCIONES, faltaEnElReporte, calcularContribuciones,
} from './meta4PaqueteContribuciones.js';
import {
  NECESIDADES_AUSENTISMO, TITULOS_AUSENTISMO, COLUMNAS_AUSENTISMO, calcularAusentismo,
} from './meta4PaqueteAusentismo.js';
import {
  NECESIDADES_ACREDITACION, TITULOS_ACREDITACION, COLUMNAS_ACREDITACION, ARCHIVOS_ACREDITACION, calcularAcreditacion,
} from './meta4PaqueteAcreditacion.js';
import {
  NECESIDADES_PLANILLAS, TITULOS_PLANILLAS, COLUMNAS_PLANILLAS, ARCHIVOS_PLANILLAS, calcularPlanilla10, calcularPlanilla12,
} from './meta4PaquetePlanillas.js';
import {
  NECESIDADES_HABERES, TITULOS_HABERES, COLUMNAS_HABERES, calcularSac, calcularConceptoFalta, calcularAumentoSinRetro, dia30, DIAS_SEMESTRE, TOL_DIAS_SAC,
} from './meta4PaqueteHaberes.js';
import { TITULOS_GANANCIAS, COLUMNAS_GANANCIAS } from './axtonGanancias.js';
import { NECESIDADES_GANANCIAS, calcularGananciasDelPaquete } from './meta4Ganancias.js';
import { TITULOS_IMPUESTO, COLUMNAS_IMPUESTO, calcularImpuesto } from './gananciasImpuesto.js';
import { TITULOS_VARIACIONES, COLUMNAS_VARIACIONES, calcularVariaciones } from './gananciasVariaciones.js';
import { NECESIDADES_RECALCULO, conFilasDeGanancias } from './meta4GananciasFilas.js';
import { resumenStats, resumenPorLegajo } from './resumenStats.js';
import { sinMovimientosDe } from './semaforo.js';
import { renderResumenDetalle, renderVerdict, renderTiles, renderIssues, renderChecks } from '../ui/resultBlocks.js';
import { renderFichasPanel } from '../ui/fichaList.js';
import { renderCasosDelPaquete } from '../ui/casosDelPaquete.js';
import { reciboHtml, resumenHtml, comoLoCalculoHtml } from '../ui/reciboNetos.js';
import { renderExportMenu } from '../ui/exportMenu.js';
import { downloadCsv, copyRowsToClipboard } from '../utils/exportData.js';
import { formatAmount as fmtNum } from '../utils/currency.js';
import { fechaCorta, periodToLabel } from '../utils/dates.js';

// ── Criterios (a la vista, para cambiarlos en un solo lugar) ─────────────────

/** Umbral de variación del neto, en %, si el cliente no cargó el suyo (`umbral_neto_pct`). D-131; antes era 20. */
export const UMBRAL_NETOS_PCT = PARAM_DEFS.umbral_neto_pct.default;

/** Meses antes del controlado que miran la habitualidad de un haber (MESES_HABITUAL del script). */
export const MESES_HABITUAL = 3;

/**
 * 01: un ajuste pagado después e imputado a un mes anterior cuenta como "cobró
 * el concepto ese mes" sólo si es al menos este porcentaje de lo que vale el
 * concepto en los meses comparados. Corte confirmado por Guille el 04/12/2026:
 * si el descarte vuelve no habitual a un concepto, se avisa en el hallazgo.
 */
export const AJUSTE_CHICO = 0.10;

/**
 * 16: meses desde el alta en que termina el período de prueba cuando no está
 * cargado (MESES_PRUEBA del script, LCT art. 92 bis).
 */
export const MESES_PRUEBA = 6;

/** 04: ventana del saldo de sobregiros, contando el mes controlado (Guille, 04/12/2026: 12 meses). */
export const MESES_SOBREGIRO = 12;

/** 04: Meta4 no guarda el plan de recupero pactado (lo dice la nota del control). */
const FALTA_PLAN = '[FALTA: dónde guarda Meta4 el plan de recupero pactado]';

/** Un peso: tolerancia de aportes (02), de netos imposibles (17) y del anticipo sin cubrir (01). */
const TOL_PESO = 1;

/** Un centavo de float que no es diferencia (TOLERANCIA_IGUAL del script). */
const TOL_IGUAL = 0.01;

/** Alícuotas de aportes personales: son de la ley (24.241 art. 11, 19.032 y 23.660), no del cliente. */
export const ALICUOTAS = { jub: 0.11, ley: 0.03, os: 0.03 };
/** Suma de los aportes personales de ley: 17 %. */
const APORTES_PERSONALES = ALICUOTAS.jub + ALICUOTAS.ley + ALICUOTAS.os;
/**
 * 01: alícuota marginal máxima de Ganancias para una persona (ley 20.628, art. 94):
 * de un haber no habitual nunca se retiene más que esto, así que tampoco se devuelve más.
 */
const GANANCIAS_MAXIMA = 0.35;
/** 01: el descuento sindical, por el nombre del concepto. Un préstamo o una compra del sindicato no es un aporte. */
const SINDICATO_RE = /\b(cuota|aporte|contrib)\w*.*(sindic|gremi)|(sindic|gremi).*\b(cuota|aporte|contrib)|solidari/;
const NO_SINDICATO_RE = /prest|credito|ayuda|seguro|turismo|farmacia|compra|mutual|orden/;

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
  // Hay bases (AYSA, Ford) sin el total: ahí se suman sus partes, el mes y el SAC siempre y las vacaciones si están.
  jub:       { ids: ['6005'], label: 'Jubilación total (mes + SAC)', partes: ['6000', '6002'], siEsta: ['6003'] },
  ley:       { ids: ['6018'], label: 'Ley 19.032 total (mes + SAC)', partes: ['6010', '6012'], siEsta: ['6013'] },
  os:        { ids: ['6041'], label: 'Obra social total (mes + SAC)', partes: ['6030', '6034'], siEsta: ['6035'] },
  jub_sac:   { ids: ['4992'], label: 'Jubilación sobre SAC' },
  ley_sac:   { ids: ['4993'], label: 'Ley 19.032 sobre SAC' },
  os_sac:    { ids: ['4994'], label: 'Obra social sobre SAC' },
  sac:       { ids: ['5845'], label: 'SAC pagado' },
  sac_impo:  { ids: ['5820'], label: 'SAC imponible' },
  dias_sac_1: { ids: ['3614'], label: 'Días del primer semestre' },
  dias_sac_2: { ids: ['3624'], label: 'Días del segundo semestre' },
  vac_pagos: { ids: ['3550'], label: 'Días de vacaciones pagos' },
  vac_desc:  { ids: ['450'],  label: 'Días de vacaciones descontados' },
  // 04: además del número, el nombre tiene que ser de la familia (ver runM4pSobregiros).
  sobregiro: { ids: ['8508'], label: 'Ajuste por neto negativo (sobregiro)' },
  recupero:  { ids: ['8505'], label: 'Recupero del ajuste negativo' },
};

/** 05: el importe de las vacaciones, y el nombre de lo que paga el anticipo ("Anticipo Vacaciones", "Lic. por Vacaciones Ad."). */
const CONC_VACACIONES = '3553';
const ANTICIPO_VACACIONES = /^(?!.*(desc|unid|dias)).*(antic\w*\.? .*vacac|vacac\w* (antic|ad\b|adel))/;
/** 02: tope de aportes en los parámetros por sociedad (el nombre tiene que decir "tope"). */
const CONC_TOPE = { id: '606', palabra: 'tope' };
/** 02: "Obra Social Ley 23660 S/SAC": su fórmula suma al SAC imponible el SAC sobre acuerdos. */
const CONC_OS_SAC = 6034;
/** La remuneración imponible y el total de haberes con aporte (con el SAC): sus fórmulas dicen qué totales llevan aporte (02). */
const CONC_IMPONIBLE = '5810', CONC_CON_APORTE = '5840';

// ── Utilidades de período ────────────────────────────────────────────────────

/** 'AAAA-MM' corrido k meses (k puede ser negativo). */
export function mesMas(period, k) {
  const [a, m] = period.split('-').map(Number);
  const t = a * 12 + (m - 1) + k;
  return `${String(Math.floor(t / 12)).padStart(4, '0')}-${String((t % 12) + 1).padStart(2, '0')}`;
}

const primerDia = (period) => `${period}-01`;

/**
 * Importe al centavo, mitad para arriba como redondea Meta4. La suma de filas en
 * float deja residuos (1,005 × 100 = 100,4999…): se lee con 12 cifras antes de
 * redondear, que es lo que el script hace en Decimal.
 */
const centavos = (v) => {
  const s = v < 0 ? -1 : 1;
  return (s * Math.round(Number((Math.abs(v) * 100).toPrecision(12)))) / 100 || 0;
};
/** Porcentaje sin el ruido del float, para que un 10 % justo no supere el umbral de 10. */
const redondoPct = (v) => Math.round(v * 1e6) / 1e6;
function ultimoDia(period) {
  const [a, m] = period.split('-').map(Number);
  const d = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return `${period}-${String(d).padStart(2, '0')}`;
}
const entre = (iso, desde, hasta) => !!iso && iso >= desde && iso <= hasta;
/** 'AAAA-MM-DD' + días (puede ser negativo). */
function diaMas(iso, k) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + k);
  return d.toISOString().slice(0, 10);
}
/** 'AAAA-MM-DD' + k meses, con el día recortado al último del mes de llegada. */
function fechaMasMeses(iso, k) {
  const destino = mesMas(iso.slice(0, 7), k);
  const ult = Number(ultimoDia(destino).slice(8));
  return `${destino}-${String(Math.min(Number(iso.slice(8, 10)), ult)).padStart(2, '0')}`;
}
const mesesEntre = (x, y) => (Number(y.slice(0, 4)) * 12 + Number(y.slice(5, 7))) - (Number(x.slice(0, 4)) * 12 + Number(x.slice(5, 7)));

function norm(txt) {
  return String(txt ?? '').toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[.\s]+/g, ' ').trim();
}
const idNum = (v) => String(v ?? '').trim().replace(/\.0+$/, '');
const sumar = (xs) => xs.reduce((s, x) => s + x, 0);

// ── El paquete en memoria ────────────────────────────────────────────────────

/**
 * Arma el modelo del paquete: el acumulado largo sumado por legajo, pago,
 * imputación y tipo de pago, más los maestros que usan los controles. Es el
 * equivalente de la clase `Datos` del script.
 *
 * @param {Record<string, object[]>} tablas - nombre de tabla → filas del CSV
 * @param {{ legajoKeyMode?: string, empresas?: string[], parametros?: object|null, empresaExtraccion?: string|null }} [opts]
 *   empresas: si la base tiene varias, a cuáles se restringe (vacío = todas).
 *   parametros: los del cliente tal como se guardan ({ cliente, empresas, motivos }).
 *   empresaExtraccion: la empresa con la que el portero filtró la bajada (resumen.json), si filtró.
 */
export function armarPaquete(tablas, { legajoKeyMode, empresas = [], parametros = null, empresaExtraccion = null } = {}) {
  // Una tabla que siempre tiene datos y llegó sin filas vale como si no hubiera venido (PQA-12).
  tablas = Object.fromEntries(Object.entries(tablas).filter(([t, filas]) => !vinoVacia(t, filas)));
  const keyFn = makeLegajoKey(legajoKeyMode);
  const empresasSel = new Set((empresas || []).map(e => String(e).trim()).filter(Boolean));

  // Historia de empresas por legajo, para el corte por empresa a la fecha del
  // pago: la ÚLTIMA fila que empezó antes o el mismo día del pago, sin mirar su
  // fin (una final se paga después de la baja, con la fila ya cerrada).
  const armarHistoria = (filasHist) => {
    const hist = new Map();
    for (const r of filasHist || []) {
      const leg = keyFn(r.ID_EMPLEADO);
      if (!hist.has(leg)) hist.set(leg, []);
      hist.get(leg).push({
        inicio: fechaPaquete(r.FEC_INICIO), fin: fechaPaquete(r.FEC_FIN), empresa: String(r.ID_EMPRESA ?? '').trim(),
        sociedad: String(r.ID_SOCIEDAD ?? '').trim() || null,
      });
    }
    for (const filas of hist.values()) filas.sort((a, b) => String(a.inicio).localeCompare(String(b.inicio)));
    return hist;
  };
  const histEmp = armarHistoria(tablas.hist_empresas);
  const empresasDeLaBase = [...new Set([...histEmp.values()].flat().map(h => h.empresa).filter(Boolean))].sort();

  /** Empresa del legajo en un día: la última fila que empezó antes o ese día (de la sociedad, si se sabe). */
  const empresaEnHistoria = (hist, leg, dia, sociedad = null) => {
    let ult = null;
    for (const h of hist.get(leg) || []) {
      if (sociedad && h.sociedad && h.sociedad !== sociedad) continue;
      if (h.inicio && h.inicio <= dia) ult = h;
    }
    return ult ? ult.empresa : null;
  };
  const empresaEn = (leg, dia, sociedad = null) => empresaEnHistoria(histEmp, leg, dia, sociedad);

  // Tablas que el portero suma con la v3 (`extra`): se usan sólo si vinieron con
  // sus columnas; si no, cada control sigue con el criterio anterior y lo dice.
  const usable = (t) => Array.isArray(tablas[t]) && (!tablas[t].length || !columnasFaltantes(t, Object.keys(tablas[t][0])).length);
  // Con corte por empresa, la historia de empresas de TODA la base (el 01 y el 07).
  const histEmpBase = usable('hist_empresas_base') ? armarHistoria(tablas.hist_empresas_base) : null;
  const estuvoEnLaEmpresa = (leg) => (histEmp.get(leg) || []).some(h => empresasSel.has(h.empresa));
  const filtraEmpresa = empresasSel.size > 0;

  // Acumulado largo: T[legajo|pago|imputación|tipo de pago] → { columna: suma }.
  // Llega ya sumado por legajo tal como vino (`nuevoAcumulado`, que se arma
  // mientras se lee el archivo); acá se le aplica la clave de legajo del cliente
  // (dos legajos '007' y '7' pueden ser el mismo, D-038: se SUMAN) y el corte
  // por empresa a la fecha de cada pago. Lo que el corte deja afuera no se
  // tira: el 01 busca ahí el neto del mes anterior cobrado en otra empresa de la
  // base, y el 07 los pagos de quien cambió de empresa (v3).
  const acum = tablas.acumulado_largo?.esAcumulado ? tablas.acumulado_largo : acumularFilas(tablas.acumulado_largo || []);
  const T = new Map();
  const porMes = new Map();          // 'AAAA-MM' → Map(legajo → Set(clave de T))
  const porLeg = new Map();          // legajo → [clave de T]
  const Tfuera = new Map();
  const porMesFuera = new Map();
  const sociedad = new Map();
  const filaSociedad = new Map();
  const sociedadesDelMes = new Map(); // 'AAAA-MM' → Map(legajo → Set(sociedad)), también de lo que deja afuera el corte
  const colsConValor = new Set();    // sólo de lo que pasó el corte por empresa
  const ilegibles = acum.ilegibles;
  let fueraDeEmpresa = 0;            // filas del acumulado
  const indexar = (mapa, mes, leg, k) => {
    if (!mapa.has(mes)) mapa.set(mes, new Map());
    const m = mapa.get(mes);
    if (!m.has(leg)) m.set(leg, new Set());
    m.get(leg).add(k);
  };
  for (const e of acum.entradas.values()) {
    const leg = keyFn(e.legajo);
    const { pago, imput } = e;
    const tp = e.tp ?? '';
    const k = `${leg}|${pago}|${imput ?? ''}|${tp}`;
    const mes = pago.slice(0, 7);
    if (e.sociedad) {
      if (!sociedadesDelMes.has(mes)) sociedadesDelMes.set(mes, new Map());
      const m = sociedadesDelMes.get(mes);
      if (!m.has(leg)) m.set(leg, new Set());
      for (const x of e.sociedades || [e.sociedad]) m.get(leg).add(x);
    }
    const empresaPago = filtraEmpresa ? empresaEn(leg, pago) : null;
    if (filtraEmpresa && !empresasSel.has(empresaPago)) {
      fueraDeEmpresa += e.filas;
      if (!Tfuera.has(k)) Tfuera.set(k, { leg, pago, imput, tp, empresa: empresaPago, sociedad: e.sociedad, cols: new Map() });
      const cols = Tfuera.get(k).cols;
      for (const [col, v] of e.cols) cols.set(col, (cols.get(col) || 0) + v);
      indexar(porMesFuera, mes, leg, k);
      continue;
    }
    if (e.sociedad && e.filaSociedad > (filaSociedad.get(leg) ?? -1)) {
      sociedad.set(leg, e.sociedad);
      filaSociedad.set(leg, e.filaSociedad);
    }
    if (!T.has(k)) { T.set(k, { leg, pago, imput, tp, sociedad: e.sociedad, cols: new Map() }); (porLeg.get(leg) || porLeg.set(leg, []).get(leg)).push(k); }
    const cols = T.get(k).cols;
    for (const [col, v] of e.cols) { cols.set(col, (cols.get(col) || 0) + v); colsConValor.add(col); }
    indexar(porMes, mes, leg, k);
  }

  // Filas del acumulado por concepto (RC, sin columna): por mes y legajo, con la
  // clave de legajo del cliente y el mismo corte por empresa. Sólo las leen el
  // 09 y el 11; los controles que suman por columna no las ven.
  const rcPorMes = new Map();        // 'AAAA-MM' → Map(legajo → [{ pago, imput, concs }])
  const conceptosRc = new Set();
  for (const e of (acum.porConcepto || new Map()).values()) {
    const leg = keyFn(e.legajo);
    if (filtraEmpresa && !empresasSel.has(empresaEn(leg, e.pago))) continue;
    const mes = e.pago.slice(0, 7);
    if (!rcPorMes.has(mes)) rcPorMes.set(mes, new Map());
    const m = rcPorMes.get(mes);
    if (!m.has(leg)) m.set(leg, []);
    m.get(leg).push({ pago: e.pago, imput: e.imput, concs: e.concs });
    for (const c of e.concs.keys()) conceptosRc.add(c);
  }

  // Con corte por empresa, el neto de TODA la base del mes y el anterior
  // (`netos_base`): el 01 busca ahí el mes anterior cobrado en otra empresa y el
  // 07 los pagos de quien cobró antes de que empezara su fila. Una fila con fecha
  // o importe ilegible se cuenta y se dice; nunca vale cero.
  const clavesT = new Set([...T.values()].map(t => `${t.leg}|${t.pago}|${t.imput ?? ''}`));
  let netosBase = null;
  let netosBaseIlegibles = 0;
  if (usable('netos_base')) {
    netosBase = new Map();             // 'AAAA-MM' → Map(legajo → [fila])
    for (const r of tablas.netos_base) {
      const pago = fechaPaquete(r.fec_pago), importe = numPaquete(r.importe ?? r.valor);
      if (!pago || importe === null) { netosBaseIlegibles++; continue; }
      const leg = keyFn(r.legajo);
      const fila = { leg, sociedad: String(r.sociedad ?? '').trim() || null, pago, imput: fechaPaquete(r.fec_imputacion),
        concepto: idNum(r.id_concepto), importe };
      const mes = pago.slice(0, 7);
      if (!netosBase.has(mes)) netosBase.set(mes, new Map());
      const m = netosBase.get(mes);
      if (!m.has(leg)) m.set(leg, []);
      m.get(leg).push(fila);
    }
  }

  // Historia completa de sobregiros y recuperos (`sobregiros_historia`), con el
  // mismo corte por empresa que el acumulado.
  let sobregirosHistoria = null;
  let sobregirosIlegibles = 0;
  if (usable('sobregiros_historia')) {
    sobregirosHistoria = [];
    for (const r of tablas.sobregiros_historia) {
      const pago = fechaPaquete(r.fec_pago), importe = numPaquete(r.importe ?? r.valor);
      if (!pago || importe === null) { sobregirosIlegibles++; continue; }
      const leg = keyFn(r.legajo);
      if (filtraEmpresa && !empresasSel.has(empresaEn(leg, pago))) continue;
      sobregirosHistoria.push({ leg, sociedad: String(r.sociedad ?? '').trim() || null, pago,
        columna: String(r.columna ?? '').trim().toUpperCase(), concepto: String(r.id_concepto ?? '').trim(), importe });
    }
  }

  // Qué columnas existen en el acumulado. Con `rl_columnas` se sabe aunque estén
  // en cero; sin ella sólo se ven las que tienen algún valor, y la pantalla lo
  // aclara (no se puede distinguir "no existe" de "vino en cero").
  const colsRl = tablas.rl_columnas
    ? new Set(tablas.rl_columnas.map(r => String(r.columna ?? '').trim().toUpperCase()).filter(Boolean))
    : colsConValor;

  const conceptos = new Map();
  for (const r of tablas.conceptos || []) {
    const id = idNum(r.ID_CONCEPTO);
    if (id) conceptos.set(id, r);
  }

  // Totales de la liquidación y normas: qué columnas suman a cada total según
  // el bitmap SALIDA_TOTAL (posición = id del total − 1), como el script.
  const totales = new Map();
  for (const r of tablas.totales || []) {
    const id = parseInt(r.ID_TOTAL, 10);
    if (Number.isFinite(id)) totales.set(id, String(r.N_TOTAL ?? ''));
  }
  const colDeConcepto = (idConcepto) => {
    const c = conceptos.get(idNum(idConcepto));
    const col = String(c?.N_ACUMULADO ?? '').trim().toUpperCase();
    return col && colsRl.has(col) ? col : null;
  };

  const fases = new Map();
  for (const r of tablas.fases_alta || []) {
    const leg = keyFn(r.ID_EMPLEADO);
    if (filtraEmpresa && !estuvoEnLaEmpresa(leg) && histEmp.size) continue;
    if (!fases.has(leg)) fases.set(leg, []);
    fases.get(leg).push({ alta: fechaPaquete(r.FEC_ALTA_EMPLEADO), baja: fechaPaquete(r.FEC_BAJA), antiguedad: fechaPaquete(r.FEC_ANTIGUEDAD) });
  }

  const tpEmpl = new Map();
  for (const r of tablas.hist_tp_empl || []) {
    const leg = keyFn(r.ID_EMPLEADO);
    if (!tpEmpl.has(leg)) tpEmpl.set(leg, []);
    tpEmpl.get(leg).push(r);
  }

  // Fórmulas vigentes (si el paquete las trae): texto sin los comentarios ('…).
  const formulas = new Map();
  for (const r of tablas.formulas_vigentes || []) {
    const id = idNum(r.ID_CONCEPTO);
    if (!id) continue;
    formulas.set(id, `${formulas.get(id) || ''} ${String(r.LONG_INFO ?? '')}`);
  }

  // Lo que el control 01 necesita por legajo y mes (`_c01_por_legajo`), armado
  // la primera vez que se pide: lo normal (imputado al mes del pago), los
  // ajustes por mes de pago y los mismos ajustes por mes de imputación.
  const cacheMeses = new Map();

  // Parámetros del cliente (D-110): norma → cliente → la empresa del LEGAJO. Se
  // resuelven por empresa, una vez cada una; un legajo sin fila en la historia
  // de empresas toma sólo la capa del cliente. Los avisos (desconocidos, tipo
  // inválido) salen de todas las capas guardadas.
  const cfgParam = parametros && typeof parametros === 'object' ? parametros : {};
  const empresasCfg = Object.keys(cfgParam.empresas || {}).sort();
  const cacheParam = new Map();
  const resueltosEmpresa = (empresa) => {
    const k = empresa || '';
    if (!cacheParam.has(k)) cacheParam.set(k, resolverParametros(parametros, empresa ? [empresa] : []));
    return cacheParam.get(k);
  };
  const resueltos = resueltosEmpresa(null);
  const avisosParametros = resolverParametros(parametros, empresasCfg).avisos;
  const empresaCache = new Map();

  const paquete = {
    tablas, keyFn, empresasDeLaBase, empresasSel: [...empresasSel],
    ilegibles, fueraDeEmpresa,
    colsRlDerivadas: !tablas.rl_columnas,
    mesesConPagos: [...porMes.keys()].sort(),
    sociedad, fases, histEmp, tpEmpl,
    /** El portero bajó la base entera (no filtró por empresa): lo de otras empresas está en el paquete. */
    baseEntera: !String(empresaExtraccion ?? '').trim(),
    empresaExtraccion: String(empresaExtraccion ?? '').trim() || null,
    hayFuera: Tfuera.size > 0,
    /** ¿Algo de esta corrida depende de la empresa de cada legajo (el corte, o un parámetro cargado por empresa)? */
    usaEmpresas: filtraEmpresa || empresasCfg.length > 0,
    /**
     * Legajos con pagos de más de una sociedad en un mismo mes: [{ legajo, sociedades }]. Pueden ser dos
     * personas con el mismo número, y acá sus importes van sumados. No está el que la historia de empresas
     * muestra que pasó de una a otra. Con corte por empresa, sólo los que alguna vez estuvieron en ellas.
     */
    legajosEnVariasSociedades(period) {
      return [...(sociedadesDelMes.get(period) || [])]
        .filter(([leg, socs]) => socs.size > 1 && (!filtraEmpresa || !histEmp.has(leg) || estuvoEnLaEmpresa(leg)))
        .filter(([leg, socs]) => !esPaseEntreSociedades(histEmpBase?.get(leg) || histEmp.get(leg), [...socs]))
        .map(([legajo, socs]) => ({ legajo, sociedades: [...socs].sort() }))
        .sort((a, b) => a.legajo.localeCompare(b.legajo, 'es', { numeric: true }));
    },
    /** Historia de empresas de toda la base (`hist_empresas_base`), o null si no vino. */
    histEmpBase,
    /** Netos de toda la base (`netos_base`): Map mes → Map legajo → filas, o null si no vino. */
    netosBase,
    netosBaseIlegibles,
    /** Historia completa de 8508/8505 (`sobregiros_historia`), ya cortada por empresa, o null si no vino. */
    sobregirosHistoria,
    sobregirosIlegibles,
    /** Empresa del legajo un día según la historia de toda la base (null si no está o no vino la tabla). */
    empresaEnBase(leg, dia, sociedad = null) { return histEmpBase ? empresaEnHistoria(histEmpBase, leg, dia, sociedad) : null; },
    /** Filas de `netos_base` de un legajo y mes que no son pagos que ya están en el acumulado del corte. */
    netosBaseFuera(leg, period) {
      return (netosBase?.get(period)?.get(leg) || []).filter(r => !clavesT.has(`${r.leg}|${r.pago}|${r.imput ?? ''}`));
    },
    /** La capa del cliente resuelta, con los avisos de todas las capas. */
    parametros: { ...resueltos, avisos: avisosParametros },

    /** Empresa del legajo en el mes: la de su último pago del mes (o la del último día), null si no tiene fila. */
    empresaDe(leg, period) {
      const k = `${leg}|${period}`;
      if (!empresaCache.has(k)) empresaCache.set(k, empresaEn(leg, paquete.fechaPago(leg, period) || ultimoDia(period)));
      return empresaCache.get(k);
    },
    /** Empresa del legajo un día cualquiera (la última fila de su historia que empezó antes o ese día), o null. */
    empresaEl(leg, dia) { return empresaEn(leg, dia); },
    /** Parámetros resueltos para un legajo (norma → cliente → su empresa). */
    paramsDe(leg, period) { return resueltosEmpresa(paquete.empresaDe(leg, period)); },
    /** Valor efectivo de un parámetro, para un legajo; sin legajo, el de la capa del cliente. */
    param(nombre, leg, period) {
      return (leg === undefined ? resueltos : paquete.paramsDe(leg, period)).valores[nombre];
    },
    /**
     * Valor efectivo para un legajo, y lo anota en `lista` si es distinto del de
     * por defecto (`usar_param`), con la empresa a la que aplicó.
     */
    usarParam(nombre, lista, leg, period) {
      if (leg === undefined) return usarParametro(resueltos, nombre, lista);
      const emp = paquete.empresaDe(leg, period);
      return usarParametro(resueltosEmpresa(emp), nombre, lista, emp);
    },
    /**
     * Para la pantalla: los parámetros de la capa del cliente distintos de la
     * norma, y los que cada empresa en juego cambia respecto del cliente (aunque
     * vuelvan al valor de la norma).
     */
    parametrosPorNivel() {
      const out = parametrosDistintos(resueltos).filter(d => d.origen === 'cliente');
      const enJuego = empresasSel.size ? empresasCfg.filter(e => empresasSel.has(e)) : empresasCfg;
      for (const e of enJuego) {
        const r = resueltosEmpresa(e);
        for (const [nombre, origen] of Object.entries(r.origen)) {
          if (origen !== `empresa ${e}` || JSON.stringify(r.valores[nombre]) === JSON.stringify(resueltos.valores[nombre])) continue;
          out.push({ nombre, valor: r.valores[nombre], motivo: r.motivos[nombre] || '', origen });
        }
      }
      return out;
    },

    /** Columna del acumulado de un concepto ancla, o null si la base no la tiene. */
    col(ancla) {
      return paquete.colsAncla(ancla)[0] ?? null;
    },

    /**
     * Columnas del acumulado que forman un ancla. Casi siempre es una sola. Los totales de
     * aportes del 02 (jub, ley, os) se pueden reemplazar por cliente con los parámetros
     * concepto_total_*, que son una lista de conceptos que se suman: hay bases (AYSA) donde el
     * total del mes y el del SAC están en conceptos distintos (6015 + 6002). Si a algún concepto
     * de la lista le falta la columna, no hay ancla: devuelve [].
     */
    colsAncla(ancla) {
      const otros = paquete.idsOtros(ancla);
      if (otros) {
        const cols = otros.map(id => colDeConcepto(id));
        return cols.every(Boolean) ? cols : [];
      }
      for (const id of META4_ANCLAS[ancla].ids) {
        const col = colDeConcepto(id);
        if (col) return [col];
      }
      return (paquete.idsPartes(ancla) || []).map(id => colDeConcepto(id));
    },

    /** Conceptos que se suman porque la base no guarda el total del ancla ni el cliente puso otros, o null. */
    idsPartes(ancla) {
      const { ids, partes, siEsta = [] } = META4_ANCLAS[ancla];
      if (!partes || paquete.idsOtros(ancla) || ids.some(id => colDeConcepto(id)) || !partes.every(id => colDeConcepto(id))) return null;
      return [...partes, ...siEsta.filter(id => colDeConcepto(id))];
    },

    /** La frase que dice qué aportes salen de sumar sus partes, o ''. */
    notaPartes() {
      const con = ['jub', 'ley', 'os'].map(k => [META4_ANCLAS[k], paquete.idsPartes(k)]).filter(([, ids]) => ids);
      return con.length ? `La base no guarda el total de estos aportes y se suman sus partes: ${con.map(([a, ids]) => `${a.label}, ${ids.join(' + ')}`).join('; ')}.` : '';
    },

    /** Conceptos que el cliente puso en lugar del ancla (parámetro concepto_total_*), o null. */
    idsOtros(ancla) {
      const lista = ['jub', 'ley', 'os'].includes(ancla) ? resueltos.valores[`concepto_total_${ancla}`] : null;
      return Array.isArray(lista) && lista.length ? lista.map(String) : null;
    },

    /** Números de concepto de un ancla (los del cliente si los cambió, si no los de la semilla). */
    idsAncla(ancla) {
      return paquete.idsOtros(ancla) || paquete.idsPartes(ancla) || META4_ANCLAS[ancla].ids;
    },

    /** Columna del acumulado de cualquier número de concepto, o null. */
    colConcepto: colDeConcepto,

    /** Por qué no se encontró la columna de un ancla, en castellano. */
    faltaAncla(ancla) {
      const ids = paquete.idsAncla(ancla), { label } = META4_ANCLAS[ancla];
      const otros = paquete.idsOtros(ancla);
      if (otros) {
        const sin = otros.find(id => !colDeConcepto(id)) ?? otros[0];
        return paquete.faltaConcepto(sin, `${label}, parámetro concepto_total_${ancla}`);
      }
      return paquete.faltaConcepto(ids.join('/'), label, ids.map(id => conceptos.get(id)).find(Boolean));
    },
    faltaConcepto(id, label, c = conceptos.get(idNum(id))) {
      if (!c) return `el concepto ${id} (${label}) no está en el catálogo de conceptos del paquete`;
      const col = String(c.N_ACUMULADO ?? '').trim();
      if (!col) return `el concepto ${id} (${label}) no graba en ninguna columna del acumulado largo`;
      return `la columna ${col} del concepto ${id} (${label}) no está en el acumulado largo`
        + (tablas.rl_columnas ? '' : ' (el paquete no trae rl_columnas: puede existir y haber venido toda en cero)');
    },

    /** Legajos con algún valor en el acumulado en los pagos del mes. */
    liquidados(period) {
      return [...(porMes.get(period)?.keys() || [])].sort();
    },

    /** Las entradas del acumulado (pago, imputación, tipo de pago) de un legajo en un mes. */
    entradas(leg, period) {
      return [...(porMes.get(period)?.get(leg) || [])].map(k => T.get(k));
    },

    /** Las filas del acumulado por concepto (RC) de un legajo en un mes: [{ pago, imput, concs: Map(concepto → suma) }]. */
    entradasRc(leg, period) { return rcPorMes.get(period)?.get(leg) || []; },
    /** Legajos con alguna fila del acumulado por concepto (RC) en el mes. */
    legajosRc(period) { return [...(rcPorMes.get(period)?.keys() || [])]; },
    /** Conceptos que tienen alguna fila en el acumulado por concepto (RC). */
    conceptosRc,

    /** Lo mismo, de lo que el corte por empresa dejó afuera. */
    entradasFuera(leg, period) {
      return [...(porMesFuera.get(period)?.get(leg) || [])].map(k => Tfuera.get(k));
    },
    legajosFuera(period) { return [...(porMesFuera.get(period)?.keys() || [])].sort(); },

    /** Todas las entradas del acumulado que pasaron el corte (para recorrer la historia entera). */
    todasLasEntradas() { return T.values(); },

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

    /**
     * Por legajo, mes → columna → suma, separado como `_c01_por_legajo`: `nor`
     * lo imputado al mes del pago, `rpag` los ajustes (imputados a un mes
     * anterior) por mes de pago y `rimp` los mismos ajustes por mes de imputación.
     */
    mesesDeLegajo(leg) {
      if (cacheMeses.has(leg)) return cacheMeses.get(leg);
      const nor = new Map(), rpag = new Map(), rimp = new Map();
      const sumarEn = (mapa, mes, cols) => {
        if (!mapa.has(mes)) mapa.set(mes, new Map());
        const m = mapa.get(mes);
        for (const [c, v] of cols) m.set(c, (m.get(c) || 0) + v);
      };
      for (const k of porLeg.get(leg) || []) {
        const t = T.get(k);
        const mp = t.pago.slice(0, 7);
        const mi = t.imput ? t.imput.slice(0, 7) : mp;
        if (mi < mp) { sumarEn(rpag, mp, t.cols); sumarEn(rimp, mi, t.cols); } else sumarEn(nor, mp, t.cols);
      }
      const out = { nor, rpag, rimp };
      cacheMeses.set(leg, out);
      return out;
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
    /** Todos los conceptos del catálogo, por número. */
    conceptos,

    /** Ids de los totales cuyo nombre (normalizado) cumple la prueba. */
    totalesPorNombre(prueba) {
      return [...totales.entries()].filter(([, n]) => prueba(norm(n))).map(([id]) => id);
    },
    nombreTotal(id) { return totales.get(id) || ''; },

    /** Columnas de los conceptos que suman a un total, según el bitmap de las normas. */
    colsQueSumanA(idTotal) {
      const out = new Set();
      for (const r of tablas.normas || []) {
        const bm = String(r.SALIDA_TOTAL ?? '');
        if (bm.length >= idTotal && bm[idTotal - 1] === '1') {
          const col = colDeConcepto(r.ID_CONCEPTO);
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
        const col = colDeConcepto(r.ID_CONCEPTO);
        if (col) out.add(col);
      }
      return [...out].sort();
    },

    /** Columnas de conceptos que son un total o se llaman "acumulado…" (para el 18). */
    colsTotalesYAcumulados() {
      const out = new Set();
      for (const r of tablas.normas || []) {
        if (!String(r.ID_TOTAL ?? '').trim()) continue;
        const col = colDeConcepto(r.ID_CONCEPTO);
        if (col) out.add(col);
      }
      for (const c of conceptos.values()) {
        const col = String(c.N_ACUMULADO ?? '').trim().toUpperCase();
        if (col && colsRl.has(col) && norm(c.NOMBRE_LARGO).includes('acumulad')) out.add(col);
      }
      return [...out].sort();
    },

    /** Por columna: los nombres (normalizados) de sus conceptos y de los totales que esos conceptos son (`_c18_nombres`). */
    nombresPorColumna() {
      const out = new Map();
      const add = (col, n) => { if (!out.has(col)) out.set(col, new Set()); out.get(col).add(n); };
      for (const c of conceptos.values()) {
        const col = String(c.N_ACUMULADO ?? '').trim().toUpperCase();
        if (col) add(col, norm(c.NOMBRE_LARGO));
      }
      for (const r of tablas.normas || []) {
        const id = parseInt(String(r.ID_TOTAL ?? '').trim(), 10);
        if (!Number.isFinite(id)) continue;
        const col = String(conceptos.get(idNum(r.ID_CONCEPTO))?.N_ACUMULADO ?? '').trim().toUpperCase();
        if (col && totales.has(id)) add(col, norm(totales.get(id)));
      }
      return out;
    },

    /** Nombre del concepto en el catálogo del paquete, o '' si no está. */
    nombreConcepto(id) {
      return String(conceptos.get(idNum(id))?.NOMBRE_LARGO ?? '');
    },

    /** ¿El paquete trae las fórmulas vigentes? */
    hayFormulas: formulas.size > 0,
    /** El texto de la fórmula de un concepto, sin los comentarios. */
    textoFormula(idc) { return String(formulas.get(idNum(idc)) || '').replace(/'[^\n]*/g, ' '); },
    /** Conceptos que usa la fórmula de otro (#1234 o @1234; ##60 y @@74 son datos del sistema). */
    referencias(idc) {
      const txt = paquete.textoFormula(idc).replace(/##\d+|@@\d+/g, ' ');
      return new Set([...txt.matchAll(/[#@](\d+)/g)].map(m => m[1]));
    },

    /**
     * Valor de un parámetro por sociedad vigente un día (`param_en` del script).
     * Devuelve { valor, nota }: valor null si no hay, si hay dos distintos o si
     * el número es otro concepto.
     */
    valorSociedad({ id, palabra }, soc, dia) {
      const filas = (tablas.val_sociedad || []).filter(r => idNum(r.ID_CONCEPTO) === id && String(r.ID_SOCIEDAD ?? '').trim() === String(soc ?? '').trim());
      if (filas.length && !norm(filas[0].NOMBRE_LARGO).includes(palabra)) {
        return { valor: null, nota: `el concepto ${id} de los parámetros por sociedad no es "${palabra}"` };
      }
      const vigentes = filas.filter(r => {
        const ini = fechaPaquete(r.FEC_INICIO), fin = fechaPaquete(r.FEC_FIN);
        return ini && ini <= dia && (!fin || fin >= dia);
      });
      // Un VALOR vacío o ilegible no es cero: el parámetro no tiene valor (y se dice).
      const ilegibles = vigentes.filter(r => numPaquete(r.VALOR) === null);
      if (ilegibles.length) {
        return { valor: null, nota: `el concepto ${id} de los parámetros por sociedad (sociedad ${soc || 'sin dato'}) vigente al ${dia} tiene el valor vacío o ilegible ("${String(ilegibles[0].VALOR ?? '').trim()}")` };
      }
      const vig = new Set(vigentes.map(r => numPaquete(r.VALOR)));
      if (!vig.size) return { valor: null, nota: `sin valor del concepto ${id} en los parámetros por sociedad (sociedad ${soc || 'sin dato'}) vigente al ${dia}` };
      if (vig.size > 1) return { valor: null, nota: `dos valores distintos del concepto ${id} vigentes al ${dia} (sociedad ${soc})` };
      return { valor: [...vig][0], nota: '' };
    },
  };
  return paquete;
}

// ── Qué necesita cada control (lo lee la pantalla para "qué puedo correr") ───

/**
 * Por control: tablas obligatorias, cuántos meses de pagos necesita (contando
 * el controlado) y qué conceptos ancla. `evaluarNecesidades` arma con esto el
 * estado de cada control sin lógica aparte por control.
 *
 * Además (specs/paquete-meta4-que-corre.md):
 *   · `opcionales`: tablas o columnas que mejoran el control pero no lo frenan.
 *     `sinElla` dice qué no mira sin ella; la pantalla lo muestra antes de
 *     correr ("listo con menos") y el resultado lo repite. `falta(paquete,
 *     carga)` es la MISMA condición con la que el control escribe su nota
 *     (si no se declara: la tabla no vino o le faltan columnas obligatorias).
 *     Así lo que se avisa antes de correr es lo que el control hace al correr.
 *   · `pide`: lo que el analista puede completar en la pantalla. Hoy sólo
 *     'neto': el concepto del neto, que se guarda como el parámetro
 *     neto_por_concepto.
 *   · `archivos`: tipos de archivo del período que no vienen en el paquete (claves
 *     de `ARCHIVOS_PERIODO`: la planilla de novedades del cliente, el archivo de
 *     acreditación del banco). Sin ellos el control queda en "necesita un dato" y
 *     la pantalla los pide.
 */
/**
 * Los archivos del período que la pantalla sabe pedir. `varios`: se pueden soltar
 * varios juntos (quincenas, versiones de una planilla, más de un banco).
 */
export const ARCHIVOS_PERIODO = {
  planilla: {
    label: ARCHIVOS_PLANILLAS.planilla.label, ayuda: ARCHIVOS_PLANILLAS.planilla.ayuda,
    acepta: '.xlsx,.xlsm,.xls', varios: true,
  },
  acreditacion: {
    label: ARCHIVOS_ACREDITACION.acreditacion.label, ayuda: ARCHIVOS_ACREDITACION.acreditacion.ayuda,
    acepta: ARCHIVOS_ACREDITACION.acreditacion.acepta, varios: true,
  },
  // 13 y 14: el ZIP del F.572 que se baja de ARCA.
  ...ARCHIVOS_FISCAL,
};

const SIN_MODALIDAD_16 = 'no reconoce la modalidad (pasantías, plazo fijo, prueba): a todos se les calcula la prueba';

/** ¿Alguna fila de la tabla trae la columna? (columnas opcionales del parser: si no vino, no está en ninguna fila). */
const tieneColumna = (p, tabla, col) => (p.tablas[tabla] || []).some(r => col in r);
/** 05: ¿el acumulado trae el tipo de pago con algún valor? */
const hayTipoDePago = (p) => [...p.todasLasEntradas()].some(t => t.tp);
/**
 * 07: con qué historia se asigna la empresa del legajo. `porImputacion`: la
 * empresa sale de la historia al último día del mes de imputación (si no, del
 * corte a la fecha de pago); `tablaHist`: la historia que usa.
 */
function historiaDotacion(p) {
  const conBase = !p.baseEntera && !!p.histEmpBase;
  const empresasCorte = p.empresasSel.length ? p.empresasSel
    : String(p.empresaExtraccion || '').split(',').map(x => x.trim()).filter(Boolean);
  const porImputacion = !!((p.empresasSel.length && p.baseEntera) || (conBase && empresasCorte.length));
  return { conBase, empresasCorte, porImputacion, tablaHist: conBase ? 'hist_empresas_base' : 'hist_empresas' };
}
const historiaTraeSociedad = (p, tabla) => (p.tablas[tabla] || []).some(r => String(r.ID_SOCIEDAD ?? '').trim());

/**
 * Lo que 17 y 18 exigen del paquete además de las tablas, los meses y el neto, y que antes sólo se
 * descubría al correr ("No corrió"): la pantalla lo comprueba antes con estas mismas funciones, así
 * un control no figura "listo" y después falla. Devuelven el motivo, o null si está.
 */
const MOTIVO_SIN_HABERES = 'el paquete no trae el total de haberes que este control necesita';
const MOTIVO_SIN_TOTALES = 'el paquete no trae los totales ni los acumulados que este control necesita';
const chequeoHaberes = (p) => (p.colsDeTotales(p.totalesPorNombre(n => n === 'haberes')).length ? null : MOTIVO_SIN_HABERES);
const chequeoTotales = (p) => (p.colsTotalesYAcumulados().length ? null : MOTIVO_SIN_TOTALES);

const APORTES_OPCIONALES = [
  { tabla: 'hist_tp_empl', falta: p => !p.tablas.hist_tp_empl,
    sinElla: 'no reconoce las pasantías ni los jubilados (falta la situación de revista de cada legajo)' },
  { tabla: 'mod_contrat', falta: p => !!p.tablas.hist_tp_empl && !p.tablas.mod_contrat,
    sinElla: 'reconoce las pasantías sólo por la modalidad 27, no por el nombre de la modalidad' },
  { tabla: 'cod_condici', falta: p => !!p.tablas.hist_tp_empl && !p.tablas.cod_condici,
    sinElla: 'no reconoce a los jubilados (condición de SICOSS)' },
  { tabla: 'formulas_vigentes', falta: p => !!p.col('sac_impo') && !p.hayFormulas,
    sinElla: 'no suma el SAC sobre acuerdos a la base del SAC de obra social, ni comprueba si la remuneración suma otros totales con aporte' },
];
const NECESITA_APORTES = {
  tablas: ['acumulado_largo', 'conceptos', 'totales', 'normas', 'val_sociedad', 'fases_alta'], meses: 1, anclas: ['jub', 'ley', 'os'], sociedad: true, tambienLee: ['situa_revis'],
  opcionales: APORTES_OPCIONALES, pide: [], archivos: [],
};

export const NECESIDADES = {
  // 01: el mes y los 3 anteriores para la habitualidad (v3: la ventana es la del mes controlado).
  m4p_netos: {
    tablas: ['acumulado_largo', 'conceptos', 'totales', 'normas'], meses: 1 + MESES_HABITUAL, anclas: ['neto'],
    opcionales: [
      { tabla: 'fases_alta', falta: p => !p.tablas.fases_alta,
        sinElla: 'no reconoce las altas ni los egresos del mes: los egresos con liquidación final entran en la comparación' },
      { tabla: 'netos_base', falta: p => !p.netosBase && !p.baseEntera,
        sinElla: 'el mes anterior se busca sólo en la empresa del corte, no en el resto de la base' },
      { tabla: 'hist_empresas_base', falta: p => !!p.netosBase && !p.histEmpBase,
        sinElla: 'el neto del mes anterior cobrado en otra empresa de la base sale "sin empresa"' },
    ],
    pide: ['neto'], archivos: [],
  },
  // Con los reportes de Axton puede no venir ninguna fecha de ingreso: corre igual y lo dice.
  m4p_aportes: { ...NECESITA_APORTES, enAxton: { ...NECESITA_APORTES, tablas: NECESITA_APORTES.tablas.filter(t => t !== 'fases_alta'),
    opcionales: [{ tabla: 'fases_alta', falta: p => !p.tablas.fases_alta,
      sinElla: 'no identifica los ingresos ni las bajas: aplica a todos el tope del SAC del semestre entero' }, ...APORTES_OPCIONALES] } },
  m4p_vacaciones: {
    tablas: ['acumulado_largo', 'conceptos'], meses: 2, anclas: ['vac_pagos', 'vac_desc'],
    opcionales: [
      { tabla: 'acumulado_largo', columna: 'tp_pago', falta: p => !hayTipoDePago(p),
        sinElla: 'compara todo junto, sin separar por tipo de pago' },
    ],
    pide: [], archivos: [],
  },
  m4p_bancarios: {
    tablas: ['acumulado_largo', 'conceptos', 'datos_pago', 'formas_pago'], meses: 1, anclas: ['neto'],
    opcionales: [
      { tabla: 'bancos', falta: p => !p.tablas.bancos, sinElla: 'el banco sale "sin nombre"' },
      { tabla: 'datos_pago', columna: 'ID_BANCO', falta: p => !tieneColumna(p, 'datos_pago', 'ID_BANCO'),
        sinElla: 'no controla la transferencia con CBU y sin banco, ni el banco contra la entidad del CBU' },
      { tabla: 'datos_pago', columna: 'NUM_CUENTA', falta: p => !tieneColumna(p, 'datos_pago', 'NUM_CUENTA'),
        sinElla: 'no lee un CBU cargado en el número de cuenta ni reconoce una cuenta sueldo por número' },
      { tabla: 'datos_pago', columna: 'FEC_ULT_ACTUALIZAC', falta: p => !tieneColumna(p, 'datos_pago', 'FEC_ULT_ACTUALIZAC'),
        sinElla: 'no informa los cambios de CBU del mes' },
      { tabla: 'fases_alta', falta: p => tieneColumna(p, 'datos_pago', 'FEC_ULT_ACTUALIZAC') && !p.tablas.fases_alta,
        sinElla: 'no identifica los ingresos del mes: el primer dato de pago de un ingreso sale como un cambio' },
      { tabla: 'empleados', falta: p => !p.tablas.empleados,
        sinElla: 'no detecta un CUIL repetido, ni si dos legajos con el mismo CBU son la misma persona' },
    ],
    pide: [], archivos: [],
  },
  m4p_dotacion: {
    tablas: ['acumulado_largo', 'fases_alta', 'hist_empresas'], meses: 2, anclas: [],
    tambienLee: ['cambios_ficha', ...CAMPOS_FICHA.flatMap(c => [c.historia, c.catalogo])],
    opcionales: [
      { tabla: 'netos_base', falta: p => { const h = historiaDotacion(p); return h.porImputacion && h.conBase && !p.netosBase; },
        sinElla: 'no entra quien cobró en otra empresa de la base antes de que empezara su fila' },
      { tabla: 'hist_empresas_base', falta: p => !historiaDotacion(p).porImputacion && !p.baseEntera,
        sinElla: 'los pases entre empresas se miran sólo dentro de la empresa para la que se pidió la extracción' },
      { tabla: 'hist_empresas', columna: 'ID_SOCIEDAD',
        falta: p => { const h = historiaDotacion(p); return h.porImputacion && !historiaTraeSociedad(p, h.tablaHist); },
        sinElla: 'un mismo número de legajo en dos sociedades no se puede separar' },
    ],
    pide: [], archivos: [],
  },
  // 04: las anclas se resuelven adentro, porque un cliente sin sobregiros es "no aplica", no "no corre".
  m4p_sobregiros: {
    tablas: ['acumulado_largo', 'conceptos'], meses: MESES_SOBREGIRO, anclas: [],
    opcionales: [
      { tabla: 'sobregiros_historia', falta: p => !p.sobregirosHistoria,
        sinElla: 'mira sólo los meses que trae el acumulado, no la historia completa de sobregiros' },
    ],
    pide: [], archivos: [],
  },
  // 16: sin fases_alta, hist_tp_empl y mod_contrat corre con las fechas cargadas.
  // La condición es la del control: la tabla no vino o le faltan columnas.
  m4p_vencimientos: {
    tablas: ['acumulado_largo', 'hist_contratos'], meses: 1, anclas: [],
    opcionales: [
      { tabla: 'hist_contratos', falta: p => p.tablas.hist_contratos?.length === 0,
        sinElla: `${FALTAN_CONTRATOS}: no hay ninguna fecha de fin de contrato ni de prueba para mirar` },
      { tabla: 'fases_alta', sinElla: 'no reconoce los egresos del mes y el fin de prueba sin fecha no se calcula: sólo mira las fechas cargadas' },
      { tabla: 'hist_tp_empl', sinElla: SIN_MODALIDAD_16 },
      { tabla: 'mod_contrat', sinElla: SIN_MODALIDAD_16 },
    ],
    pide: [], archivos: [],
  },
  m4p_netos_imposibles: {
    tablas: ['acumulado_largo', 'conceptos', 'totales', 'normas'], meses: 1, anclas: ['neto'],
    chequeos: [chequeoHaberes],
    opcionales: [], pide: ['neto'], archivos: [],
  },
  m4p_negativos: {
    tablas: ['acumulado_largo', 'conceptos', 'normas'], meses: 1, anclas: [],
    chequeos: [chequeoTotales],
    opcionales: [
      { tabla: 'ausentismos', falta: p => !p.tablas.ausentismos,
        sinElla: 'el presentismo negativo se mira sólo contra el egreso, no contra las ausencias cargadas' },
      { tabla: 'fases_alta', falta: p => !p.tablas.fases_alta,
        sinElla: 'no reconoce los egresos del mes: el presentismo negativo de quien egresó sale para revisar' },
      { tabla: 'totales', falta: p => !p.tablas.totales,
        sinElla: 'reconoce los totales de licencias, retenciones y presentismo sólo por el nombre del concepto, no por el del total' },
    ],
    pide: [], archivos: [],
  },
  // 03, 13, 14 y 19: viven en meta4PaqueteFiscal.js.
  ...NECESIDADES_FISCAL,
  // 09, 11 y 22 (meta4PaqueteEntregables.js).
  ...NECESIDADES_ENTREGABLES,
  // 08, 12 (base y planilla), 10 y 20.
  ...NECESIDADES_CONTRIBUCIONES,
  ...NECESIDADES_AUSENTISMO,
  ...NECESIDADES_PLANILLAS,
  ...NECESIDADES_ACREDITACION,
  ...NECESIDADES_HABERES,
  ...NECESIDADES_GANANCIAS,
  ...NECESIDADES_RECALCULO,
};

/** Lo que necesita un control según de qué sistema es la carga: `enAxton` es para el que lee otra cosa con los reportes de Axton. */
export function necesidadesDe(controlId, sistema) {
  const nec = NECESIDADES[controlId];
  return (sistema === 'axton' && nec?.enAxton) || nec;
}

/**
 * Lo que el control no va a mirar con esta carga: el texto de cada opcional que
 * falta, sin repetir. Sin paquete armado no se puede saber (y el control no
 * corre igual).
 */
function opcionalesFaltantes(nec, carga, paquete) {
  if (!paquete) return { sinMirar: [], noAplica: [] };
  const out = [], noAplica = [];
  for (const o of nec.opcionales || []) {
    const falta = o.falta
      ? o.falta(paquete, carga)
      : !carga.tablas[o.tabla] || vinoVacia(o.tabla, carga.tablas[o.tabla]) || !!carga.faltantesPorTabla?.[o.tabla]?.length;
    if (!falta) continue;
    // Falta, pero en este cliente no hace falta: se aclara y no cuenta como algo que el control deja de mirar.
    const porQue = o.noAplica?.(paquete);
    if (porQue) { if (!noAplica.includes(porQue)) noAplica.push(porQue); }
    else if (!out.includes(o.sinElla)) out.push(o.sinElla);
  }
  return { sinMirar: out, noAplica };
}

/**
 * El estado de un control con este paquete y este período:
 *   · 'listo': tiene todo;
 *   · 'listo_con_menos': tiene lo obligatorio, pero falta algo opcional
 *     (`sinMirar` dice qué no va a mirar);
 *   · 'necesita_dato': lo único que falta se completa en la pantalla (`pide`);
 *   · 'no_puede': falta algo que sólo da una extracción nueva, o un concepto
 *     que no tiene parámetro. `pedirDeNuevo` = el motivo es una tabla, una
 *     columna, meses de pagos o la sociedad del acumulado.
 * `noAplica`: la parte del control que este cliente no necesita, y por qué se sabe.
 * `motivos` vacío = puede correr. Cada motivo está en castellano y dice qué pedir.
 *
 * @param {string} controlId
 * @param {{ tablas: Record<string, object[]>, faltantesPorTabla?: Record<string, string[]>, cortadas?: Record<string, string>, sistema?: 'axton' }} carga
 * @param {object|null} paquete - el modelo de `armarPaquete`, o null si no se pudo armar
 * @param {string} period - 'AAAA-MM'
 * @returns {{ estado: 'listo'|'listo_con_menos'|'necesita_dato'|'no_puede', motivos: string[], sinMirar: string[], noAplica: string[], pide: string[], pedirDeNuevo: boolean }}
 */
export function evaluarNecesidades(controlId, carga, paquete, period, archivos = {}) {
  const nec = necesidadesDe(controlId, carga?.sistema);
  if (!nec) return { estado: 'no_puede', motivos: [`no hay definición de qué necesita el control ${controlId}`], sinMirar: [], noAplica: [], pide: [], faltanArchivos: [], pedirDeNuevo: false };
  const { sinMirar, noAplica } = opcionalesFaltantes(nec, carga, paquete);
  for (const [a, sinEl] of Object.entries(nec.archivosOpcionales || {})) if (!(archivos?.[a] || []).length) sinMirar.push(sinEl);
  const motivos = [];
  const motivosNeto = [];
  const faltanArchivos = [];
  let pedirDeNuevo = false;
  const cerrar = () => {
    // "Necesita un dato" = lo único que falta lo completa el analista en la pantalla: el neto y/o los archivos del período.
    const pidenNeto = motivosNeto.length > 0 && (nec.pide || []).includes('neto');
    const soloPedidos = motivos.length > 0 && motivos.length === motivosNeto.length + faltanArchivos.length
      && (motivosNeto.length === 0 || pidenNeto);
    const estado = soloPedidos ? 'necesita_dato' : motivos.length ? 'no_puede' : sinMirar.length ? 'listo_con_menos' : 'listo';
    const pide = soloPedidos ? [...(motivosNeto.length ? ['neto'] : []), ...(faltanArchivos.length ? ['archivos'] : [])] : [];
    return { estado, motivos, sinMirar, noAplica, pide, faltanArchivos: soloPedidos ? [...faltanArchivos] : [], pedirDeNuevo };
  };
  for (const t of nec.tablas) {
    if (!carga.tablas[t]) { if (!carga.cortadas?.[t]) motivos.push(`falta la tabla ${t}`); }   // si se perdió, lo dice motivosCortadas
    else if (vinoVacia(t, carga.tablas[t])) motivos.push(`la tabla ${t} vino vacía (sólo el encabezado) y siempre tiene datos: falló la extracción`);
    else if (carga.faltantesPorTabla?.[t]?.length) {
      motivos.push(`a la tabla ${t} le faltan las columnas ${carga.faltantesPorTabla[t].join(', ')}`);
    }
  }
  motivos.push(...motivosCortadas(nec, carga, paquete));
  if (motivos.length) pedirDeNuevo = true;
  if (motivos.length || !paquete) return cerrar();
  for (let k = 0; k < nec.meses; k++) {
    const mes = mesMas(period, -k);
    if (!paquete.tieneMes(mes)) {
      motivos.push(`el acumulado no trae pagos de ${mes} (necesita ${nec.meses} mes${nec.meses === 1 ? '' : 'es'}: hay que pedir el paquete con más meses)`);
      pedirDeNuevo = true;
      break;
    }
  }
  const neto = (m) => { motivos.push(m); motivosNeto.push(m); };
  for (const a of nec.anclas) {
    if (a !== 'neto') { if (!paquete.col(a)) motivos.push(paquete.faltaAncla(a)); continue; }
    // El neto de una empresa que lo paga por otro concepto (parámetro
    // neto_por_concepto) es ese concepto: se pide la columna de cada neto en juego.
    const liq = paquete.liquidados(period);
    const conceptosNeto = new Set(liq.length ? liq.map(l => paquete.param('neto_por_concepto', l, period)) : [paquete.param('neto_por_concepto')]);
    for (const c of [...conceptosNeto].sort()) {
      if (c === null || c === undefined) { if (!paquete.col('neto')) neto(paquete.faltaAncla('neto')); }
      else if (!paquete.colConcepto(c)) neto(paquete.faltaConcepto(String(c), 'neto del cliente, parámetro neto_por_concepto'));
    }
  }
  // Lo que el control exige del contenido del paquete (no de la pantalla): hay que pedir el paquete de nuevo.
  for (const chequeo of nec.chequeos || []) {
    const m = chequeo(paquete, period);
    if (m) { motivos.push(m); pedirDeNuevo = true; }
  }
  for (const a of nec.archivos || []) {
    if (!(archivos?.[a] || []).length) {
      const m = `falta el archivo del período: ${ARCHIVOS_PERIODO[a]?.label || a}`;
      motivos.push(m); faltanArchivos.push(a);
    }
  }
  if (nec.sociedad && paquete.liquidados(period).length && !paquete.liquidados(period).some(l => paquete.sociedad.get(l))) {
    // `sociedad` puede decir por qué la necesita el control; si no, es por el tope de aportes (02).
    motivos.push(`el acumulado no trae la sociedad de cada legajo (columna sociedad): ${typeof nec.sociedad === 'string' ? nec.sociedad : 'el tope de aportes es por sociedad'}`);
    pedirDeNuevo = true;
  }
  return cerrar();
}

/**
 * Para el campo "Concepto del neto" de la pantalla: de dónde sale lo que falta.
 * `cliente`: algún legajo toma el neto de la capa del cliente (o el 9000) y su
 * columna no está; eso se arregla guardando el concepto para el cliente.
 * `empresas`: las empresas que tienen cargado su propio neto_por_concepto con un
 * concepto que no está en el paquete; eso no lo arregla el cliente, se corrige
 * en el editor de parámetros, en la capa de la empresa.
 *
 * @returns {{ cliente: boolean, empresas: { empresa: string, concepto: number }[] }}
 */
export function diagnosticoNeto(paquete, period) {
  const liq = paquete.liquidados(period);
  const empresas = new Map();
  let cliente = false;
  for (const l of liq.length ? liq : [undefined]) {
    const r = l === undefined ? paquete.parametros : paquete.paramsDe(l, period);
    const c = r.valores.neto_por_concepto;
    const origen = String(r.origen.neto_por_concepto || '');
    if (c === null || c === undefined ? paquete.col('neto') : paquete.colConcepto(c)) continue;
    if (origen.startsWith('empresa ')) empresas.set(origen.slice('empresa '.length), c);
    else cliente = true;
  }
  return { cliente, empresas: [...empresas].sort().map(([empresa, concepto]) => ({ empresa, concepto })) };
}

/**
 * Lo que el analista escribió en "Concepto del neto" antes de guardarlo como el
 * parámetro neto_por_concepto del cliente: entero mayor que cero, con motivo, y
 * que el concepto grabe en una columna del acumulado de este paquete.
 *
 * @returns {{ error: string } | { valor: number, motivo: string }}
 */
export function validarNetoParaGuardar(concepto, motivo, paquete) {
  const txt = String(concepto ?? '').trim();
  const mot = String(motivo ?? '').trim();
  if (!/^\d+$/.test(txt) || Number(txt) <= 0) return { error: 'El concepto del neto tiene que ser un número entero mayor que cero.' };
  if (!mot) return { error: 'Falta el motivo: es lo que lee el analista en los resultados, al lado de "específico del cliente".' };
  if (!paquete) return { error: 'No se guardó: no hay paquete cargado para comprobar el concepto.' };
  const n = Number(txt);
  if (!paquete.colConcepto(n)) return { error: `No se guardó: ${paquete.faltaConcepto(String(n), 'neto')}. Revisá el número.` };
  return { valor: n, motivo: mot };
}

// ── Pieza común de resultados ────────────────────────────────────────────────

function sinPaquete(mapping) {
  return !mapping?.paquete || !mapping?.period
    ? { error: 'No llegó el paquete de Meta4 o el período: este control se corre desde la pantalla "Paquete Meta4".' }
    : null;
}

function noCorrio(period, motivos, extra = {}) {
  return { error: `Sin controlar: ${motivos.join('; ')}.`, period, ...extra };
}

function contexto(paquete) {
  const notas = [];
  if (paquete.empresasSel.length) notas.push(`Solo la empresa ${paquete.empresasSel.join(', ')} (a la fecha de cada pago).`);
  if (paquete.ilegibles) notas.push(`${paquete.ilegibles} filas del acumulado con fecha o importe ilegible quedaron afuera.`);
  return notas;
}

const ESP = ' (específico del cliente)';
const tieneBaja = (p, leg, ini, fin) => (p.fases.get(leg) || []).some(f => entre(f.baja, ini, fin));
/**
 * ¿Egresó entre esas fechas y no volvió? Quien tiene baja y otra fase que siga
 * abierta después de ella (reingreso, cambio de convenio) sigue en la empresa: no es un egreso.
 */
const egreso = (p, leg, ini, fin) => {
  const fases = p.fases.get(leg) || [];
  return fases.some(f => entre(f.baja, ini, fin)
    && !fases.some(o => o !== f && o.alta && o.alta <= fin && (!o.baja || o.baja > f.baja)));
};
const tieneAlta = (p, leg, ini, fin) => (p.fases.get(leg) || []).some(f => entre(f.alta, ini, fin));

// ── 01 Variación de netos ────────────────────────────────────────────────────

/**
 * Lo que no entra en los "haberes habituales" del contexto (Guille, 04/12/2026:
 * sin horas extras, vacaciones ni enfermedad). Se reconoce por el NOMBRE del
 * concepto, no por la columna.
 */
const EXCLUIDOS_HABITUALES = [
  ['horas extras', /\bhoras?\b.*\b(50|100)\b|\bhs\b.*\b(50|100)\b|horas? extra|\bhs extra|suplementari|esfuerzo extraord|sobretiempo/],
  ['vacaciones', /vacacion/],
  ['enfermedad', /enfermedad|accidente/],
];

/**
 * Feriado y suspensión que pueden reemplazar horas del sueldo (D-173), por el nombre del concepto. El feriado
 * trabajado, el plus y los adicionales no: se suman al sueldo.
 */
const SUSPENSION_RE = /suspen|\bsusp\b|\b223\b/;
// El feriado «no trabajado» sí reemplaza horas: se saca del texto antes de buscar «trabajado».
const FERIADO_O_SUSPENSION = (n) => (/feriad/.test(n) || SUSPENSION_RE.test(n))
  && !/trab|plus|adic|recarg|\bdif|\b(50|100)\b/.test(n.replace(/\bno trab\w*/g, ''));

const g = (dic, mes, col) => dic.get(mes)?.get(col) || 0;

/** ¿Cobró la columna ese mes, por mes de imputación? Lo liquidado en el mes, o un ajuste que no sea chico. */
function presente(nor, rimp, mes, col, ref) {
  if (g(nor, mes, col)) return true;
  const v = g(rimp, mes, col);
  return !!v && ref > 0 && Math.abs(v) >= ref * AJUSTE_CHICO;
}

/** Si quedó no habitual SOLO por descartar ajustes chicos, esos ajustes [[mes, importe]]; si no, []. */
function ajustesChicos(nor, rimp, previos, col, ref) {
  const faltan = previos.filter(x => !presente(nor, rimp, x, col, ref));
  if (!faltan.length) return [];
  const chicos = faltan.map(x => [x, g(rimp, x, col)]);
  return chicos.every(([, v]) => v) ? chicos : [];
}

/**
 * 01 de la v3. Mide el neto del mes contra el del anterior y, además, el neto
 * sin retroactivos, sin anticipos cubiertos y sin haberes no habituales; marca
 * si ese neto varía más del umbral, si varían más del umbral los haberes
 * habituales, o si hay un anticipo descontado sin pagar. Cambios contra la versión anterior (CAMBIOS-v3):
 *   · los egresos con liquidación final del mes quedan fuera;
 *   · "no habitual" se decide una vez, con los 3 meses antes del controlado, por
 *     mes de imputación y sin contar los ajustes chicos (que se avisan);
 *   · el mes anterior se busca en todas las empresas de la base;
 *   · el anticipo descontado se neutraliza sólo hasta lo pagado;
 *   · los haberes habituales (sin horas extras, vacaciones ni enfermedad) van
 *     al lado del neto, no en su lugar. En la v3 eran sólo contexto; acá además marcan.
 */
function runM4pNetosCalculo(_primaryRows, _tabRows, mapping) {
  const e = sinPaquete(mapping); if (e) return e;
  const { paquete: p, period } = mapping;
  const { motivos } = evaluarNecesidades('m4p_netos', mapping.carga, p, period);
  if (motivos.length) return noCorrio(period, motivos);

  const parametrosCliente = [];
  const umbrales = new Set();
  // El neto de cada legajo: el 9000, o el concepto del parámetro de su empresa.
  const netoDe = new Map();
  const colNetoDe = (leg) => {
    if (!netoDe.has(leg)) {
      const c = p.usarParam('neto_por_concepto', parametrosCliente, leg, period);
      netoDe.set(leg, c !== null ? p.colConcepto(c) : p.col('neto'));
    }
    return netoDe.get(leg);
  };
  const tHab = p.totalesPorNombre(n => n === 'haberes');
  if (!tHab.length) {
    return noCorrio(period, ['no hay un total llamado "Haberes" en los totales del paquete: no se pueden separar los no habituales']);
  }
  const colsHaber = p.colsQueSumanA(tHab[0]);
  const colsDesc = new Set(p.totalesPorNombre(n => n.includes('descuento')).flatMap(t => [...p.colsQueSumanA(t)]));
  const nombres = (col) => p.conceptosDeColumna(col).map(c => norm(c.NOMBRE_LARGO));
  // Anticipos (de haberes, de SAC, de bono): conceptos que se llaman "anticipo".
  // Los que dicen "descuento", "dto" o "devol" (o suman sólo a un total de
  // descuentos) son el anticipo DESCONTADO; el resto, si suma a Haberes, el PAGADO.
  // Si el catálogo ya lo dice (Axton lo sabe por el código), manda eso: 'pagado', 'descontado' o 'no'.
  const declarado = (col) => p.conceptosDeColumna(col).map(c => c.ANTICIPO).find(Boolean);
  const anticipo = new Set([...p.colsRl].filter(col => (declarado(col) ? declarado(col) !== 'no' : nombres(col).some(n => n.includes('anticip')))));
  const antDesc = [...anticipo].filter(col => (declarado(col) ? declarado(col) === 'descontado'
    : nombres(col).some(n => /\bdesc|\bdto\b|devol/.test(n)) || (colsDesc.has(col) && !colsHaber.has(col)))).sort();
  const antPag = [...anticipo].filter(col => colsHaber.has(col) && !antDesc.includes(col)).sort();
  const colsEval = [...colsHaber].filter(c => !anticipo.has(c)).sort();
  const excl = new Map();
  for (const col of colsEval) {
    const hit = EXCLUIDOS_HABITUALES.find(([, re]) => nombres(col).some(n => re.test(n)));
    if (hit) excl.set(col, hit[0]);
  }
  const feriados = new Set(colsEval.filter(col => nombres(col).length && nombres(col).every(FERIADO_O_SUSPENSION)));
  const suspensiones = new Set([...feriados].filter(col => nombres(col).every(n => SUSPENSION_RE.test(n))));
  const colIg = p.col('ganancias');
  const M = period, P = mesMas(period, -1);
  // Los aportes de cada legajo, para saber cuánto le descontaron por lo no habitual. Una columna que no
  // está, o que vino en cero para toda la nómina, no prueba nada: ese aporte se estima y se dice.
  for (const k of ['jub', 'ley', 'os']) p.usarParam(`concepto_total_${k}`, parametrosCliente);
  const conImporte = new Set(p.liquidados(M).flatMap(leg => {
    const { nor } = p.mesesDeLegajo(leg);
    return [M, P].flatMap(x => [...(nor.get(x) || [])].filter(([, v]) => v).map(([c]) => c));
  }));
  const colsAporte = new Map(['jub', 'ley', 'os'].map(k => [k, p.colsAncla(k).filter(c => conImporte.has(c))]));
  const aportesSinDato = [...colsAporte].filter(([, cs]) => !cs.length).map(([k]) => k);
  const colsSindicato = [...colsDesc].filter(col => nombres(col).some(n => SINDICATO_RE.test(n) && !NO_SINDICATO_RE.test(n))).sort();
  const colsMedidas = [...new Set([...colsAporte.values()].flat().concat(colsSindicato))];
  const ventana = Array.from({ length: MESES_HABITUAL }, (_, k) => mesMas(M, -(k + 1)));
  const legs = p.liquidados(M);

  // El neto del mes anterior cobrado en OTRA empresa de la base (pases entre
  // empresas del grupo): lo que el corte por empresa dejó afuera. Un mismo
  // número de legajo en otra sociedad es otra persona y no se suma.
  // Con corte del portero, sale de `netos_base` (el neto de toda la base): los
  // pagos que no están en el acumulado del corte, del concepto del neto de cada
  // legajo, con la empresa de la historia de toda la base.
  const otra = new Map();
  const enMes = new Set(legs);
  const sumarOtra = (leg, sociedad, imput, v, empresa) => {
    const s = p.sociedad.get(leg);
    if (s && sociedad && sociedad !== s) return;
    if (!otra.has(leg)) otra.set(leg, { neto: 0, retro: 0, empresas: new Set() });
    const o = otra.get(leg);
    o.neto += v;
    if (imput && imput.slice(0, 7) < P) o.retro += v;
    o.empresas.add(empresa || 'sin empresa');
  };
  if (p.netosBase) {
    for (const leg of legs) {
      const conc = String(p.param('neto_por_concepto', leg, period) ?? META4_ANCLAS.neto.ids[0]);
      for (const r of p.netosBaseFuera(leg, P)) {
        if (r.concepto !== conc || !r.importe) continue;
        sumarOtra(leg, r.sociedad, r.imput, r.importe, p.empresaEnBase(leg, r.pago, r.sociedad));
      }
    }
  } else {
    for (const leg of p.legajosFuera(P)) {
      if (!enMes.has(leg)) continue;           // sólo importa para quien se liquida este mes
      const colNeto = colNetoDe(leg);
      for (const t of p.entradasFuera(leg, P)) {
        const v = t.cols.get(colNeto) || 0;
        if (v) sumarOtra(leg, t.sociedad, t.imput, v, t.empresa);
      }
    }
  }

  /** Anticipo pagado y descontado en el mes, y lo que se neutraliza en el neto (`anticipos` del script). */
  function anticipos(nor, rpag, mes) {
    const pagDes = (x, conAjustes = true) => {
      const fuentes = conAjustes ? [nor, rpag] : [nor];
      const pag = sumar(fuentes.flatMap(f => antPag.map(c => g(f, x, c))));
      const des = Math.abs(sumar(fuentes.flatMap(f => antDesc.map(c => g(f, x, c)))));
      return [pag, des];
    };
    let pend = 0;
    for (const k of [...new Set([...nor.keys(), ...rpag.keys()])].sort()) {
      if (k >= mes) break;
      const [pk, dk] = pagDes(k);
      pend = Math.max(0, pend + pk - dk);
    }
    const [pag, des] = pagDes(mes);
    const cub = Math.min(des, pag + pend);
    const [pagNr, desNr] = pagDes(mes, false);
    return { pag, des, pend, cub, neutraliza: pagNr - Math.min(desNr, cub) };
  }

  /**
   * Los descuentos que trajo lo no habitual en cada mes ('A' el controlado, 'B' el anterior).
   *   · Aportes: lo que subieron las columnas de aportes del legajo contra el otro mes, sin lo
   *     que explica el cambio de sus haberes habituales, y hasta el 17 % de lo no habitual. Quien
   *     no aporta (pasante), quien está topeado o un haber no remunerativo dan lo que da su recibo.
   *     Sin esas columnas, o si el mes anterior se cobró en otra empresa, se estima.
   *   · Ganancias: lo que subió contra el otro mes, hasta el 35 % de lo no habitual.
   * Se mira lo imputado al mes: el retroactivo ya salió del neto con sus propios descuentos.
   */
  function devolucion({ nor, nh, nhA, nhB, otraEmpresa }) {
    const otro = { A: 'B', B: 'A' }, noHab = { A: nhA, B: nhB };
    const suma = (cols, x) => sumar(cols.map(c => g(nor, x, c)));
    const deSiempre = colsEval.filter(c => !nh.includes(c));
    const hab = { A: suma(deSiempre, M), B: suma(deSiempre, P) };
    const ap = { A: suma(colsMedidas, M), B: suma(colsMedidas, P) };
    const ig = { A: colIg ? g(nor, M, colIg) : 0, B: colIg ? g(nor, P, colIg) : 0 };
    // Qué parte de sus haberes aporta este legajo (0 un pasante, menos de 17 % un topeado).
    const tasa = Math.min(APORTES_PERSONALES, Math.max(0, ...['A', 'B'].map(x => (hab[x] + noHab[x] > 0 ? ap[x] / (hab[x] + noHab[x]) : 0))));
    const estimar = otraEmpresa ? ['jub', 'ley', 'os'] : aportesSinDato;
    const alicuota = sumar(estimar.map(k => ALICUOTAS[k]));
    return {
      dar(x, falta) {
        const bruto = noHab[x], y = otro[x];
        if (!(bruto > 0)) return { total: 0, aportes: 0, ganancias: 0, estimado: false, igSinDevolver: 0 };
        const topeAp = bruto * APORTES_PERSONALES;
        const comprobado = otraEmpresa ? 0 : Math.min(topeAp, Math.max(0, ap[x] - ap[y] - tasa * (hab[x] - hab[y])));
        const subaIg = Math.max(0, ig[x] - ig[y]), topeIg = Math.min(subaIg, bruto * GANANCIAS_MAXIMA);
        // Lo que dice el recibo se devuelve entero: si se recortara a lo que falta para emparejar, un
        // descuento nuevo en el otro mes quedaría tapado. El recorte es sólo para lo que se estima.
        const estimado = Math.max(0, Math.min(bruto * alicuota, topeAp - comprobado, falta - comprobado - topeIg));
        const aportes = centavos(comprobado + estimado);
        const ganancias = centavos(topeIg);
        const total = centavos(aportes + ganancias);
        return { total, aportes, ganancias, estimado: estimar.length > 0 && estimado > 0,
          igSinDevolver: total < falta ? centavos(subaIg - topeIg) : 0 };
      },
    };
  }

  // El recibo (D-220): lo que se le liquidó los dos meses, para que en pantalla se vea de dónde sale la variación.
  const conRecibo = new Set();
  const reciboDe = (leg, { nor, rpag, o, medido, antA, antB, ra, rbEmp }) => {
    const lineas = armarRecibo({
      haberes: colsHaber, descuentos: colsDesc, noHabituales: new Set(medido.nh), anticipos: anticipo,
      meses: {
        ant: { nor: nor.get(P) || new Map(), retro: rpag.get(P) || new Map(), hab: medido.hb, retroNeto: rbEmp + o.retro, neutraliza: antB.neutraliza,
          dev: medido.devB, otra: o.neto, otraRetro: o.retro },
        act: { nor: nor.get(M) || new Map(), retro: rpag.get(M) || new Map(), hab: medido.ha, retroNeto: ra, neutraliza: antA.neutraliza, dev: medido.devA },
      },
    });
    lineas.forEach(([, que]) => conRecibo.add(que));
    return lineas;
  };
  /** Columna → [número, nombre, familia del descuento, 1 haber / 0 descuento, 1 si es de los haberes habituales] de las
   *  que aparecen en algún recibo. */
  const conceptosDelRecibo = () => Object.fromEntries([...conRecibo].filter(c => colsHaber.has(c) || colsDesc.has(c)).sort().map(col => {
    const cs = p.conceptosDeColumna(col);
    // Axton corre un millón el número que choca con uno reservado: en pantalla va el del cliente.
    const numero = (c) => { const n = Number(idNum(c.ID_CONCEPTO)); return String(n > 1e6 && col === `C${n - 1e6}` ? n - 1e6 : idNum(c.ID_CONCEPTO)); };
    const familia = colsHaber.has(col) ? '' : col === colIg ? 'ig' : colsMedidas.includes(col) ? 'ap' : familiaDeDescuento(nombres(col));
    return [col, [cs.map(numero).join(' / '), cs.map(c => String(c.NOMBRE_LARGO ?? '').trim().replace(/\s+/g, ' ')).filter(Boolean).join(' / '),
      familia, colsHaber.has(col) ? 1 : 0, colsEval.includes(col) && !excl.has(col) ? 1 : 0]];
  }));

  const filas = [], miradas = [];
  const bajas = [];
  const reingresos = [];
  let algunNeto = false, conAnticipo = 0;
  for (const leg of legs) {
    const { nor, rpag, rimp } = p.mesesDeLegajo(leg);
    const colNeto = colNetoDe(leg);
    if (g(nor, M, colNeto) || g(rpag, M, colNeto) || g(nor, P, colNeto) || g(rpag, P, colNeto) || otra.has(leg)) algunNeto = true;
    if (egreso(p, leg, primerDia(M), ultimoDia(M))) {
      bajas.push(leg);
      filas.push({ legajo: leg, netoAct: centavos(g(nor, M, colNeto) + g(rpag, M, colNeto)), baja: true, alerta: false, sugerencia: null,
        varPct: null, varHabPct: null, obs: 'Egreso con liquidación final del mes: queda fuera de la comparación' });
      continue;
    }
    const na = g(nor, M, colNeto) + g(rpag, M, colNeto);
    const ra = g(rpag, M, colNeto);
    const nbEmp = g(nor, P, colNeto) + g(rpag, P, colNeto);
    const rbEmp = g(rpag, P, colNeto);
    const o = otra.get(leg) || { neto: 0, retro: 0, empresas: new Set() };
    const nb = nbEmp + o.neto, rb = rbEmp + o.retro;

    // "No habitual" se decide UNA vez, con la ventana del mes controlado, y se
    // saca de los dos meses. Habitual = lo cobró en cada uno de los meses
    // anteriores en que cobró algo (un ingreso reciente tiene menos historia).
    const previos = ventana.filter(x => [...(nor.get(x)?.values() || [])].some(v => v));
    const faltaron = [];
    const avisosChicos = [];
    if (previos.length) {
      for (const col of colsEval) {
        const vm = g(nor, M, col), vp = g(nor, P, col);
        if (!vm && !vp) continue;
        const ref = Math.max(Math.abs(vm), Math.abs(vp));
        if (previos.some(x => !presente(nor, rimp, x, col, ref))) {
          faltaron.push(col);
          const chicos = ajustesChicos(nor, rimp, previos, col, ref);
          if (chicos.length) {
            const quien = p.conceptosDeColumna(col).map(c => `${idNum(c.ID_CONCEPTO)} "${String(c.NOMBRE_LARGO ?? '').trim()}"`).join(' / ') || 'sin concepto en el catálogo';
            avisosChicos.push([col, `${quien} (columna ${col}): ${chicos.map(([x, v]) => `${fmtNum(centavos(v))} imputado a ${x}`).join(', ')}`]);
          }
        }
      }
    }
    const antA = anticipos(nor, rpag, M);
    const antB = anticipos(nor, rpag, P);
    const sinPagar = centavos(antA.des - antA.cub);
    // Sin neto el mes anterior no se compara: su umbral no se usa y no se lista entre los parámetros del cliente.
    const umbral = centavos(nb) ? p.usarParam('umbral_neto_pct', parametrosCliente, leg, period) : p.param('umbral_neto_pct', leg, period);
    const fuera = (v) => v !== null && Math.abs(v) > umbral;
    const varPct = centavos(nb) ? redondoPct((na / nb - 1) * 100) : null;
    const colsAus = colsEval.filter(x => ['vacaciones', 'enfermedad'].includes(excl.get(x)));

    /** Las variaciones del legajo sacando de los dos meses las columnas `nh`. */
    const medir = (nh) => {
      const nhA = sumar(nh.map(x => g(nor, M, x)));
      const nhB = sumar(nh.map(x => g(nor, P, x)));
      let ha = centavos(na - ra - nhA - antA.neutraliza);
      let hb = centavos(nbEmp - rbEmp - nhB - antB.neutraliza + (o.neto - o.retro));
      // De lo no habitual se sacó el bruto, pero sus descuentos siguen adentro del
      // neto: sin esto, un SAC sano baja el habitual cerca de un 10 % y al mes
      // siguiente lo sube. Se devuelve lo que se puede comprobar en el propio
      // legajo; lo que no se puede comprobar se estima, y sólo hasta emparejar los
      // dos meses. Lo que sobra es un descuento de verdad (un embargo, un préstamo) y cuenta.
      const dev = devolucion({ nor, nh, nhA, nhB, otraEmpresa: !!o.neto });
      const devA = dev.dar('A', hb - ha), devB = dev.dar('B', ha - hb);
      ha = centavos(ha + devA.total);
      hb = centavos(hb + devB.total);
      // Haberes habituales (Guille, 04/12/2026): sin horas extras, vacaciones,
      // enfermedad ni lo no habitual. También marcan (PQA-1): el neto puede quedar
      // quieto porque un aumento y un descuento se tapan.
      const colsHH = colsEval.filter(x => !excl.has(x) && !nh.includes(x));
      const hhA = centavos(sumar(colsHH.map(x => g(nor, M, x))));
      const hhB = o.neto ? null : centavos(sumar(colsHH.map(x => g(nor, P, x))));
      const varHh = hhB && hhB > 0 ? Math.round((hhA / hhB - 1) * 10000) / 100 : null;
      // Los mismos haberes con vacaciones y enfermedad: quien se toma vacaciones
      // cobra menos sueldo y no le cambió nada; ése no se marca por sus haberes.
      const hvA = hhA + sumar(colsAus.map(x => g(nor, M, x)));
      const hvB = hhB === null ? 0 : hhB + sumar(colsAus.map(x => g(nor, P, x)));
      const varHv = hvB > 0 ? (hvA / hvB - 1) * 100 : null;
      const varHabPct = hb > 0 ? redondoPct((ha / hb - 1) * 100) : null;
      // Manda la variación sin retroactivos, anticipos cubiertos ni no habituales (Guille, 03/12 y 09/12/2026): un neto
      // que sube sólo por el SAC, un retroactivo o un no habitual se informa y no se marca. Sin neto habitual el mes
      // anterior, la variación cruda.
      const varia = varHabPct !== null ? fuera(varHabPct) : fuera(varPct);
      const variaHh = varHh !== null && fuera(varHh) && fuera(varHv) && (varHh > 0) === (varHv > 0);
      return { nh, nhA, nhB, ha, hb, devA, devB, hhA, hhB, varHh, varHabPct, varia, variaHh };
    };
    let medido = medir(faltaron);
    // El feriado y la suspensión reemplazan horas en unos clientes y se suman al sueldo en otros (D-173). Sacarlos
    // marca de más en los primeros y contarlos marca de más en los segundos: se marca lo que varía de las dos formas.
    // La suspensión son dos conceptos, las horas que se descuentan y lo que se paga por ellas: el descuento cuenta
    // sólo si vino el pago. Uno suelto (una sanción, una inasistencia) se sigue sacando.
    const seCobro = (c) => g(nor, M, c) > 0 || g(nor, P, c) > 0;
    const suspensionPaga = [...suspensiones].some(seCobro);
    const conFeriado = centavos(nb) === 0 ? [] : faltaron.filter(c => feriados.has(c) && (seCobro(c) || (suspensionPaga && suspensiones.has(c))));
    let txtFeriado = '';
    if (conFeriado.length && (medido.varia || medido.variaHh)) {
      const contandolo = medir(faltaron.filter(c => !conFeriado.includes(c)));
      if (!contandolo.varia && !contandolo.variaHh) {
        medido = contandolo;
        txtFeriado = ` El feriado o la suspensión (${conFeriado.join(', ')}) se cuenta como habitual: así el neto no varía más del umbral`
          + `${fuera(contandolo.varHh) ? ', y lo que se mueve en los haberes es sueldo que pasó a vacaciones o enfermedad, o al revés' : ''}.`;
      }
    }
    const { nh, nhA, nhB, ha, hb, devA, devB, hhA, hhB, varHh, varia, variaHh } = medido;
    const chicosFuera = avisosChicos.filter(([col]) => nh.includes(col)).map(([, t]) => t);
    const txtChico = chicosFuera.length
      ? ` Aviso: pago de ajuste chico, no cuenta como cobro del concepto (menos del ${Math.round(AJUSTE_CHICO * 100)} % de lo que vale en los meses comparados), y por eso el concepto se toma como no habitual: ${chicosFuera.join('; ')}.`
      : '';
    const txtCtx = hhB !== null
      ? ` Haberes habituales (sin horas extras, vacaciones, enfermedad ni no habituales): ${fmtNum(hhA)} contra ${fmtNum(hhB)} (${varHh === null ? 'sin base' : pct(varHh)}).`
      : ` Haberes habituales del mes (sin horas extras, vacaciones, enfermedad ni no habituales): ${fmtNum(hhA)}; el mes anterior se cobró en otra empresa y no hay detalle de haberes.`;
    const conAnt = sinPagar > TOL_PESO;
    const reingreso = tieneBaja(p, leg, primerDia(M), ultimoDia(M));
    const txtReingreso = reingreso
      ? ' Tuvo una baja en el mes y volvió a ingresar: el neto puede traer una liquidación final.' : '';
    const txtDev = [[devA, 'del mes', nhA], [devB, 'del mes anterior', nhB]].filter(([d]) => d.total || d.igSinDevolver).map(([d, cual, bruto]) => {
      const partes = [
        ...(d.aportes ? [`${fmtNum(d.aportes)} de aportes (${d.estimado ? `estimados: ${o.neto ? 'el mes anterior se cobró en otra empresa' : 'el paquete no trae todas las columnas de aportes'}` : 'lo que subieron en su recibo por eso'})`] : []),
        ...(d.ganancias ? [`${fmtNum(d.ganancias)} de Ganancias (lo que subió, hasta el 35 % de eso)`] : []),
      ];
      return (d.total ? ` Al neto habitual ${cual} se le devolvieron ${fmtNum(d.total)} de lo que descontaron los ${fmtNum(centavos(bruto))} no habituales: ${partes.join(' y ')}.` : '')
        + (d.igSinDevolver ? ` Ganancias ${cual} tiene ${fmtNum(d.igSinDevolver)} más de lo que explica eso (la alícuota máxima es 35 %): cuenta como descuento.` : '');
    }).join('');
    const txtAnt = conAnt
      ? ` Anticipo descontado sin anticipo pagado que lo cubra: descontado ${fmtNum(centavos(antA.des))}; pagado en el mes ${fmtNum(centavos(antA.pag))} y pagado antes sin descontar ${fmtNum(centavos(antA.pend))}; ${fmtNum(sinPagar)} descontados de más.`
      : '';
    if (conAnt) conAnticipo++;
    if (centavos(nb) === 0 && centavos(na) === 0) {             // no hay variación (lo mira 17)
      miradas.push({ legajo: leg, netoAnt: 0, netoAct: 0, dice: 'El neto es cero los dos meses' });
      continue;
    }
    const cuales = (mes, ant, dv) => [...nh.filter(x => g(nor, mes, x)).map(x => `${x} ${fmtNum(centavos(g(nor, mes, x)))}`),
      ...(centavos(ant) ? [`anticipos ${fmtNum(centavos(ant))}`] : []),
      ...(dv.aportes ? [`aportes de eso${dv.estimado ? ', estimados' : ''}: ${fmtNum(dv.aportes)}`] : []),
      ...(dv.ganancias ? [`Ganancias de eso: ${fmtNum(dv.ganancias)}`] : [])].join(', ');
    const fila = {
      legajo: leg, netoAnt: centavos(nb), netoAct: centavos(na), retro: centavos(ra), retroAnt: centavos(rb), dif: centavos(na - nb),
      habAnt: hb, habAct: ha, cualesAct: cuales(M, antA.neutraliza, devA), cualesAnt: cuales(P, antB.neutraliza, devB),
      igAnt: colIg ? centavos(g(nor, P, colIg) + g(rpag, P, colIg)) : null,
      igAct: colIg ? centavos(g(nor, M, colIg) + g(rpag, M, colIg)) : null,
      hhAnt: hhB, hhAct: hhA, varHhPct: varHh,
      otraEmpresa: o.neto ? centavos(o.neto) : null, anticipoSinPagar: conAnt ? sinPagar : null,
      varPct: null, varHabPct: null, alerta: false, obs: '', sugerencia: null,
    };
    const txtOtra = o.neto
      ? ` El mes anterior incluye ${fmtNum(centavos(o.neto))} cobrados fuera de esta empresa (${[...o.empresas].some(x => x !== 'sin empresa') ? `empresa ${[...o.empresas].filter(x => x !== 'sin empresa').sort().join(', ')}` : 'todavía sin fila en la historia de empresas a la fecha de pago'}).`
      : '';
    if (reingreso) reingresos.push(leg);
    if (centavos(nb) === 0) {
      const alta = (p.fases.get(leg) || []).some(f => f.alta && f.alta >= primerDia(P));
      fila.alerta = true;
      fila.sugerencia = conAnt ? 'real' : alta ? 'explicado' : null;
      fila.obs = `Sin neto el mes anterior en ninguna empresa de la base${alta ? ' (alta reciente)' : ''}.${txtAnt}${txtReingreso}${txtCtx}${txtChico}`;
      fila.recibo = reciboDe(leg, { nor, rpag, o, medido, antA, antB, ra, rbEmp });
      filas.push(fila);
      continue;
    }
    fila.varPct = varPct;
    fila.varHabPct = medido.varHabPct;
    umbrales.add(umbral);
    if (variaHh && !varia) fila.marcaPorHaberes = true;
    fila.alerta = varia || variaHh || conAnt;
    if (fila.alerta) {
      fila.sugerencia = conAnt ? 'real' : null;
      const base = fila.marcaPorHaberes
        ? `Los haberes habituales varían ${pct(varHh)}, más que el umbral, aunque el neto sin retroactivos, anticipos cubiertos ni no habituales queda en ${pct(fila.varHabPct ?? fila.varPct)}: hay que ver qué descuento o haber lo tapa.`
        : !varia ? 'La variación queda dentro del umbral, pero hay un anticipo descontado sin pagar.'
        : fila.varHabPct === null ? 'Sin neto habitual el mes anterior para comparar.'
          : 'La variación sigue sin retroactivos, anticipos cubiertos ni no habituales.';
      fila.obs = `${base}${txtFeriado}${txtDev}${txtOtra}${txtAnt}${txtReingreso}${txtCtx}${txtChico}`;
    } else if (fuera(fila.varPct)) {
      fila.sugerencia = 'explicado';
      fila.obs = `Informativo: el neto varía ${pct(fila.varPct)}, pero sin retroactivos, anticipos cubiertos ni no habituales (SAC incluido) queda en ${pct(fila.varHabPct)}, dentro del umbral: no se marca.${txtFeriado}${txtDev}${txtOtra}${txtReingreso}${txtCtx}${txtChico}`;
    } else if (reingreso || txtFeriado) fila.obs = `${txtFeriado}${txtReingreso}${txtCtx}`.trim();
    if (reingreso && !fila.alerta) fila.aviso = true;
    fila.recibo = reciboDe(leg, { nor, rpag, o, medido, antA, antB, ra, rbEmp });
    filas.push(fila);
  }
  // De dónde sale el neto, por columna (más de una si una empresa lo paga por otro concepto).
  const colsNeto = [...new Set(legs.map(colNetoDe))].sort();
  const colNeto = colsNeto.join(' / ') || p.col('neto');
  const deDonde = colsNeto.map(c => (c === p.col('neto') ? `columna ${c} (concepto 9000)`
    : `columna ${c} (específico del cliente: parámetro neto_por_concepto)`)).join('; ') || `columna ${p.col('neto')} (concepto 9000)`;
  // Más de uno sólo si una empresa del cliente tiene el suyo.
  const umbralTxt = [...(umbrales.size ? umbrales : [p.usarParam('umbral_neto_pct', parametrosCliente)])].sort((a, b) => a - b).map(textoValor).join(' / ');
  const base = {
    controlId: 'm4p_netos', period, mesAnterior: P, columnaNeto: colNeto, deDonde, umbralPct: umbralTxt,
    mesesHabitual: MESES_HABITUAL, anticipos: [...antPag, ...antDesc], conGanancias: !!colIg, notas: contexto(p),
    parametrosCliente,
    // Una corrida guardada antes de que los haberes habituales marcaran no lo trae: ahí eran sólo contexto.
    haberesMarcan: true,
  };
  if (legs.length && !algunNeto) {
    // Como el script ('na'): no es una falla del control, es que el cliente no
    // paga el neto por ese concepto. Se informa, no se pinta de rojo.
    return { ...base, filas: [], conteos: { evaluados: 0, alertas: 0 },
      sinDato: `El neto (${deDonde}) está en cero para todos los legajos en los dos meses: el cliente no paga el neto por ese concepto.` };
  }
  base.notas.push(`Se marca si el neto sin retroactivos, anticipos cubiertos ni no habituales (el SAC es no habitual) varía más del ${umbralTxt} % (sin ese neto el mes anterior, el neto entero), si los haberes habituales varían más de ese porcentaje (y no es sólo sueldo que pasó a vacaciones o enfermedad, o al revés), o si hay un anticipo descontado sin pagar (eso siempre, aunque se repita todos los meses). Si sólo el neto entero pasa el umbral, se informa en el legajo y no se marca.`);
  base.notas.push(`No habitual = haber (de los que suman al total "Haberes") que el legajo no cobró en alguno de los ${MESES_HABITUAL} meses anteriores al controlado, mirado por mes de imputación; `
    + `un ajuste de menos del ${Math.round(AJUSTE_CHICO * 100)} % no cuenta, y si eso lo vuelve no habitual se avisa en el legajo. Se saca de los dos meses. `
    + 'Con el feriado y la suspensión se mira de las dos formas, porque pueden reemplazar horas del sueldo: si contándolos como habituales el legajo no varía, no se marca y se dice en el legajo. No vale para el feriado trabajado, el plus por feriado ni un descuento por suspensión que vino sin su pago. '
    + 'Lo que descontó no puede parecer una baja del neto habitual, así que se le devuelve: los aportes que subieron en el propio legajo por eso (hasta el 17 % de lo no habitual) y lo que subió Ganancias (hasta el 35 %, su alícuota máxima). '
    + 'Lo que pasa de ahí es un descuento de verdad y cuenta. En cada legajo dice cuánto se devolvió.');
  if (aportesSinDato.length) {
    base.notas.push(`El paquete no trae ${aportesSinDato.map(k => META4_ANCLAS[k].label.replace(' total (mes + SAC)', '').toLowerCase()).join(', ')} de los legajos (sin columna, o en cero para todos): esos aportes de lo no habitual no se pueden comprobar y se estiman con la alícuota de ley. En quien no aporta, o en un haber no remunerativo, la estimación puede tapar un descuento.`);
  }
  base.notas.push(`Anticipos pagados: ${antPag.join(', ') || 'ninguno'}; descontados: ${antDesc.join(', ') || 'ninguno'}. El descuento se neutraliza sólo hasta lo pagado en el mes más lo pagado antes y no descontado (en los meses que trae el paquete).`);
  base.notas.push(`${bajas.length} egreso${bajas.length === 1 ? '' : 's'} con liquidación final del mes, fuera de la comparación.`
    + (p.tablas.fases_alta ? '' : ' El paquete no trae fases_alta: no se pueden reconocer los egresos del mes ni las altas.'));
  base.notas.push(`Contexto de haberes habituales: fuera por nombre del concepto ${EXCLUIDOS_HABITUALES.map(([et]) => `${et}: ${[...excl].filter(([, v]) => v === et).map(([k]) => k).sort().join(', ') || 'ninguna'}`).join('; ')}.`);
  if (p.netosBase) {
    base.notas.push(`El mes anterior se busca en todas las empresas de la base (netos_base del portero: ${otra.size} legajo${otra.size === 1 ? '' : 's'} con neto del mes anterior cobrado fuera del corte).`
      + (p.histEmpBase ? '' : ' El paquete no trae la historia de empresas de toda la base (hist_empresas_base): la empresa de esos pagos sale "sin empresa".')
      + (p.netosBaseIlegibles ? ` ${p.netosBaseIlegibles} fila${p.netosBaseIlegibles === 1 ? '' : 's'} de netos_base con fecha o importe ilegible quedaron afuera.` : ''));
  } else if (!p.baseEntera) {
    base.notas.push(`La extracción vino filtrada por la empresa ${p.empresaExtraccion} y el paquete no trae netos_base: el mes anterior se busca sólo en esa empresa.`);
  } else if (p.empresasSel.length) base.notas.push('El mes anterior se busca en todas las empresas de la base (el paquete trae la base entera).');
  filas.sort((x, y) => Number(y.alerta) - Number(x.alerta) || Math.abs(y.varPct ?? 100) - Math.abs(x.varPct ?? 100));
  return { ...base, filas, miradas, conceptosRecibo: conceptosDelRecibo(), ...(reingresos.length ? { reingresos } : {}),
    legajosAlerta: legajosDeFilas(filas), conteos: { evaluados: legs.length - bajas.length, alertas: filas.filter(f => f.alerta).length } };
}

// ── 02 Aportes con tope ──────────────────────────────────────────────────────

/** Días cotizados en el mes si el legajo entró o salió en el mes (mes comercial de 30), o null. */
function diasCotizados(p, leg, period) {
  const ini = primerDia(period), fin = ultimoDia(period);
  let mejor = null;
  for (const f of p.fases.get(leg) || []) {
    if (!(entre(f.alta, ini, fin) || entre(f.baja, ini, fin))) continue;
    const desde = f.alta && f.alta > ini ? f.alta : ini;
    const hasta = f.baja && f.baja < fin ? f.baja : fin;
    if (hasta < desde) continue;
    // Mes comercial de 30 días, como lo hace Meta4 en los clientes que
    // proporcionan el tope (auditor de la v3): el último día del mes cuenta como
    // 30 y el 31 no suma. Ingreso: 30 − día de alta + 1; baja: día de baja.
    const finDia = hasta === fin ? 30 : Math.min(Number(hasta.slice(8)), 30);
    const dias = finDia - Math.min(Number(desde.slice(8)), 30) + 1;
    mejor = mejor === null ? dias : Math.max(mejor, dias);
  }
  return mejor;
}

/** Fila de hist_tp_empl vigente un día (`_c02_tp_al`); si egresó antes, la última vigente dentro del mes. */
function tpAl(p, leg, dia, iniMes) {
  const propias = (p.tpEmpl.get(leg) || []).filter(r => fechaPaquete(r.FEC_INICIO));
  let filas = propias.filter(r => fechaPaquete(r.FEC_INICIO) <= dia && (!fechaPaquete(r.FEC_FIN) || fechaPaquete(r.FEC_FIN) >= dia));
  if (!filas.length) filas = propias.filter(r => fechaPaquete(r.FEC_INICIO) <= dia && fechaPaquete(r.FEC_FIN) && fechaPaquete(r.FEC_FIN) >= iniMes);
  filas.sort((a, b) => fechaPaquete(a.FEC_INICIO).localeCompare(fechaPaquete(b.FEC_INICIO)));
  return filas.length ? filas[filas.length - 1] : null;
}

/** Nombre de un código en una tabla de nombres de Meta4 (la primera columna N_… con texto). */
function nombreEnTabla(filas, colId, valor) {
  const r = (filas || []).find(x => String(x[colId] ?? '').trim() === String(valor ?? '').trim());
  if (!r) return '';
  const v = Object.entries(r).find(([k, x]) => k.toUpperCase().startsWith('N_') && String(x ?? '').trim());
  return v ? String(v[1]).trim() : '';
}

/** Qué aportes lleva cada régimen especial (true = el aporte normal, false = cero). Norma confirmada por Guille el 04/12/2026 (spec §12.6). */
const REGIMENES = {
  pasantia: { lleva: { jub: false, ley: false, os: false },
    texto: 'Pasantía (Ley 26.427 art. 12): sin aportes de jubilación, ley 19.032 ni obra social (confirmado por Guille, 04/12/2026)' },
  jubilado: { lleva: { jub: true, ley: false, os: false },
    texto: 'Jubilado que trabaja (Ley 24.241 art. 34): aporta jubilación 11 %; sin ley 19.032 ni obra social (confirmado por Guille, 04/12/2026)' },
};

/**
 * 02: el tope del SAC cuando los archivos no traen los días del semestre, como los reportes de Axton (D-185). Con el
 * semestre entero es medio tope. Con un ingreso o un egreso los días salen de las fechas, con meses de 30 como en el 23.
 * `menor` y `mayor` son distintos cuando las fechas no alcanzan para saberlo; `motivo` dice por qué.
 */
function topeSacSinDias(p, leg, period, tope, colSac) {
  const sem = semestreDe(period), desde = inicioSemestre(sem), ini = primerDia(desde), fin = ultimoDia(period);
  const topeDe = (dias) => centavos((tope * Math.max(0, Math.min(dias, DIAS_SEMESTRE))) / 360);
  const fases = (p.fases.get(leg) || []).filter(f => f.alta && f.alta <= fin && (!f.baja || f.baja >= ini));
  // Sin la fecha de ingreso de nadie se toma el semestre entero: el control lo dice antes de correr.
  const dias = !p.tablas.fases_alta ? [DIAS_SEMESTRE] : fases.map(f => dia30(f.baja && f.baja <= fin ? f.baja : fin) - dia30(f.alta > ini ? f.alta : ini) + 1);
  let menos = dias[0] || 0, mas = menos, motivo = '';
  if (!dias.length) [mas, motivo] = [DIAS_SEMESTRE, 'no hay una fecha de ingreso que valga para el semestre'];
  else if (dias.length > 1) [menos, mas, motivo] = [Math.min(...dias), sumar(dias), 'tiene más de un ingreso en el semestre'];
  else if (!['06', '12'].includes(period.slice(5)) && !(fases[0]?.baja && fases[0].baja <= fin)) {
    [mas, motivo] = [DIAS_SEMESTRE, 'no es el SAC de junio, el de diciembre ni el de una baja'];
  }
  const ya = sacYaTomado(p, leg, period, desde, sem, colSac).mismo;
  if (ya && !motivo) motivo = `ya había cobrado ${fmtNum(ya)} de SAC en el semestre`;
  return { menor: Math.max(0, centavos(topeDe(menos) - ya)), mayor: topeDe(mas), dias: Math.min(mas, DIAS_SEMESTRE), topeDe, motivo };
}

/** 02: el nombre dice que no lleva aporte jubilatorio (no remunerativo, o la prestación del art. 223 bis). */
const SIN_APORTE_JUB = /\bno ?rem|\bnr\b|\b223\b/;

/**
 * 02: totales que se suman a la remuneración además de "haberes con aporte". Toyota guarda aparte las actas de ajuste
 * (5900) y los plus (5895). Tiene que ser un total que suman las DOS fórmulas, la de la remuneración imponible y la de
 * haberes con aporte: la imponible sola también suma lo no remunerativo de obra social. Y lo tiene que probar lo
 * liquidado en el mes: donde sumarlo cambia la cuenta, más legajos cierran con el total que sin él.
 * `sinAporte`: lo que está adentro del total y por el nombre no lleva aporte; no se suma.
 */
function totalesConAporte(p, period, legs, colsRem, colsOsExtra) {
  const colImpo = p.colConcepto(CONC_IMPONIBLE), colConAporte = p.colConcepto(CONC_CON_APORTE);
  if (!colImpo || !colConAporte || !norm(p.nombreConcepto(CONC_IMPONIBLE)).includes('imponible') || !norm(p.nombreConcepto(CONC_CON_APORTE)).includes('con ap')) return [];
  const enImponible = p.referencias(CONC_IMPONIBLE), enConAporte = p.referencias(CONC_CON_APORTE);
  const cands = new Map();            // columna → { col, nombre, sinAporte, favor, contra }
  for (const n of p.tablas.normas || []) {
    const id = String(parseInt(n.ID_CONCEPTO, 10)), idTotal = parseInt(n.ID_TOTAL, 10), col = p.colConcepto(id);
    if (!Number.isFinite(idTotal) || !col || !enImponible.has(id) || !enConAporte.has(id) || colsRem.includes(col) || colsOsExtra.includes(col)) continue;
    const nombre = p.nombreConcepto(id).trim();
    if (SIN_APORTE_JUB.test(norm(nombre)) || SIN_APORTE_JUB.test(norm(p.nombreTotal(idTotal)))) continue;
    const sinAporte = [...p.colsQueSumanA(idTotal)].filter(c => p.conceptosDeColumna(c).some(x => SIN_APORTE_JUB.test(norm(x.NOMBRE_LARGO))));
    cands.set(col, { col, nombre, sinAporte, favor: 0, contra: 0 });
  }
  if (!cands.size) return [];
  const cols = [...cands.keys()], colsFormula = [...new Set([...enConAporte].map(id => p.colConcepto(id)).filter(Boolean))];
  for (const leg of legs) {
    const suyos = [...cands.values()].filter(t => centavos(p.suma(leg, period, [t.col])));
    if (!suyos.length) continue;
    const { valor: tope } = p.valorSociedad(CONC_TOPE, p.sociedad.get(leg), p.fechaPago(leg, period));
    // El total de haberes con aporte tiene que dar lo que dice su fórmula; si no, este legajo no prueba nada.
    if (tope === null || Math.abs(p.suma(leg, period, [colConAporte]) - p.suma(leg, period, colsFormula)) > TOL_PESO) continue;
    const todo = p.suma(leg, period, [...colsRem, ...cols]), impo = p.suma(leg, period, [colImpo]);
    for (const t of suyos) {
      const con = Math.min(todo, tope), sin = Math.min(todo - p.suma(leg, period, [t.col]), tope);
      if (Math.abs(con - sin) <= 2 * TOL_PESO) continue;      // ya pasaba el tope sin el total: da lo mismo
      if (Math.abs(impo - con) <= TOL_PESO) t.favor++; else if (Math.abs(impo - sin) <= TOL_PESO) t.contra++;
    }
  }
  return [...cands.values()].map(t => ({ ...t, suma: t.favor > t.contra, conValor: legs.filter(l => centavos(p.suma(l, period, [t.col]))).length }));
}

/**
 * 02 de la v3: los aportes personales (jubilación, ley 19.032, obra social) de
 * cada legajo contra lo esperado por la ley: alícuota × remuneración con tope,
 * más alícuota × base del SAC. Tolerancia de 1 peso.
 */
function runM4pAportesCalculo(_primaryRows, _tabRows, mapping) {
  const e = sinPaquete(mapping); if (e) return e;
  const { paquete: p, period } = mapping;
  const { motivos } = evaluarNecesidades('m4p_aportes', mapping.carga, p, period);
  if (motivos.length) return noCorrio(period, motivos);

  const parametrosCliente = [];
  const t04 = p.totalesPorNombre(n => n.includes('haber') && (n.includes('con aporte') || n.includes('c/aporte')) && !n.includes('prorr'));
  const colsRem = p.colsDeTotales(t04);
  if (!colsRem.length) return noCorrio(period, ['no hay un total de "haberes con aporte" con concepto y columna en el acumulado']);
  const colsAp = { jub: p.colsAncla('jub'), ley: p.colsAncla('ley'), os: p.colsAncla('os') };
  // Los conceptos del total que cargó el cliente se declaran en el resultado, como todo parámetro (D-110): son de
  // la capa del cliente, porque la columna se resuelve una vez por corrida y no por legajo.
  for (const k of ['jub', 'ley', 'os']) p.usarParam(`concepto_total_${k}`, parametrosCliente);
  const colsSac = { jub: p.col('jub_sac'), ley: p.col('ley_sac'), os: p.col('os_sac') };
  const colSacPag = p.col('sac');
  const colSacImpo = p.col('sac_impo');
  const semestre = Number(period.slice(5, 7)) <= 6 ? 1 : 2;
  const colDias = p.col(semestre === 1 ? 'dias_sac_1' : 'dias_sac_2');
  const ini = primerDia(period), fin = ultimoDia(period);
  const legs = p.liquidados(period);
  const notas = contexto(p);
  if (p.notaPartes()) notas.push(p.notaPartes());

  // Sumas no remunerativas con aporte de obra social: totales "Decretos p/Obra
  // Social" (sin los que dicen "no" o "sin"), "No Remun. con Aportes" y "NR solo base O.S.".
  const tOs = p.totalesPorNombre(n => ((n.includes('decret') && /o(bra)? ?soc|\bos\b/.test(n) && !/\b(no|sin)\b/.test(n))
    || (/\bno ?rem/.test(n) && n.includes('con aporte'))
    || (/\b(no ?rem|nr\b)/.test(n) && !/\b(no|sin) base\b/.test(n) && /\bbase (o\.? ?s\b|obra soc)/.test(n))));
  const colsOsExtra = p.colsDeTotales(tOs);
  const otrosTotales = totalesConAporte(p, period, legs, colsRem, colsOsExtra), seSuman = otrosTotales.filter(t => t.suma);
  const colsSinAporte = [...new Set(seSuman.flatMap(t => t.sinAporte))];
  // SAC sobre acuerdos: los conceptos de SAC que suma la fórmula del 6034 además
  // del SAC imponible. Necesita las fórmulas vigentes.
  let colsSacAcu = [];
  if (colSacImpo && p.hayFormulas && norm(p.nombreConcepto(CONC_OS_SAC)).includes('sac')) {
    colsSacAcu = [...p.referencias(CONC_OS_SAC)].filter(r => r !== String(CONC_OS_SAC) && r !== META4_ANCLAS.sac_impo.ids[0])
      .filter(r => p.colConcepto(r) && norm(p.nombreConcepto(r)).includes('sac')).map(r => p.colConcepto(r));
    colsSacAcu = [...new Set(colsSacAcu)].sort();
  }

  // Fondo solidario ANSSAL guardado aparte de la obra social (`_c02_anssal`).
  // Lo automático se decide una vez con los datos del mes; el parámetro de la
  // empresa de cada legajo puede forzarlo a sí o a no.
  let colsAnssalAuto = [], notaAnssal, colsAnssalTodas = [];
  {
    const cands = new Map();
    for (const [id, c] of p.conceptos) {
      const n = norm(c.NOMBRE_LARGO);
      const num = Number(id);
      if (num >= 6000 && num < 6100 && n.includes('anssal')
        && !['porc', 'sin anssal', 's/anssal', 'contrib', 'patron', 'adic', 'report', 'recibo'].some(x => n.includes(x))) {
        const col = p.colConcepto(id);
        if (col) cands.set(id, col);
      }
    }
    const cols = [...new Set(cands.values())].sort();
    colsAnssalTodas = cols;
    if (!cols.length) notaAnssal = 'sin concepto de aporte ANSSAL con columna';
    else {
      let sOs = 0, sAns = 0, sLey = 0;
      for (const leg of legs) {
        if (p.param('obra_social_en_dos_columnas', leg, period) !== 'auto') continue;
        const vOs = p.suma(leg, period, colsAp.os), vLey = p.suma(leg, period, colsAp.ley);
        if (vOs && vLey) { sOs += vOs; sLey += vLey; sAns += p.suma(leg, period, cols); }
      }
      const yaIncluye = p.hayFormulas && [...p.idsAncla('os').flatMap(id => [...p.referencias(id)])].some(r => cands.has(r));
      if (!centavos(sAns)) notaAnssal = `automático: el ANSSAL (${cols.join('+')}) está en cero en el mes`;
      else if (yaIncluye) notaAnssal = `automático: el total de obra social (concepto ${p.idsAncla('os').join('+')}) ya incluye el ANSSAL en su fórmula`;
      else if (Math.abs(sOs + sAns - sLey) < Math.abs(sOs - sLey)) {
        colsAnssalAuto = cols;
        notaAnssal = `automático: la base guarda la obra social en dos columnas (2,55 % + 0,45 %): se suma el ANSSAL ${cols.join('+')} (detectado solo: sumado queda igual que la ley 19.032)`
          + (p.hayFormulas ? '' : '; sin las fórmulas vigentes no se pudo ver si el total de obra social ya lo incluye');
      } else notaAnssal = `automático: el ANSSAL (${cols.join('+')}) es un desglose: la obra social ya da el 3 % sin sumarlo`;
    }
  }
  const anssalDe = (leg) => {
    const modo = p.usarParam('obra_social_en_dos_columnas', parametrosCliente, leg, period);
    return modo === true ? colsAnssalTodas : modo === false ? [] : colsAnssalAuto;
  };
  const hayCond = !!p.tablas.cod_condici;
  const regimenes = {};
  const sinTope = new Map();          // sociedad → { nota, legajos }: no se controla
  let conRetro = 0, conSac = 0, conRem = 0, conOsExtra = 0, nProp = 0, sacIncompleto = 0, porUnDia = 0, conSinAporte = 0;
  const filas = [];
  for (const leg of legs) {
    const soc = p.sociedad.get(leg);
    const fp = p.fechaPago(leg, period);
    const { valor: tope, nota: notaT } = p.valorSociedad(CONC_TOPE, soc, fp);
    if (tope === null) {
      // Sin tope no hay contra qué comparar: esa sociedad no se controla (nunca con tope 0).
      if (!sinTope.has(soc || '')) sinTope.set(soc || '', { nota: notaT, legajos: 0 });
      sinTope.get(soc || '').legajos++;
      continue;
    }
    if (fp.slice(5) !== '02-29') {
      const { valor: ant } = p.valorSociedad(CONC_TOPE, soc, `${Number(fp.slice(0, 4)) - 1}${fp.slice(4)}`);
      if (ant !== null && tope < ant) {
        return noCorrio(period, [`REVISAR TOPE CARGADO: el del ${fp} (${fmtNum(tope)}) es menor que el de un año antes (${fmtNum(ant)})`], { parametrosCliente });
      }
    }
    // Lo que un total trae adentro y no lleva aporte jubilatorio (art. 223 bis) no se suma: si Meta4 lo tomó, se marca.
    const sinAporte = sumar(seSuman.map(t => p.suma(leg, period, t.sinAporte)));
    if (centavos(sinAporte)) conSinAporte++;
    const rem = p.suma(leg, period, [...colsRem, ...seSuman.map(t => t.col)]) - sinAporte;
    const osExtra = colsOsExtra.length ? p.suma(leg, period, colsOsExtra) : 0;
    if (osExtra) conOsExtra++;
    let topeEf = tope, txtProp = '';
    if (p.usarParam('tope_proporcional_ingreso_baja', parametrosCliente, leg, period)) {
      const dias = diasCotizados(p, leg, period);
      if (dias !== null && dias < 30) {
        topeEf = (tope * dias) / 30;
        nProp++;
        txtProp = ` Tope proporcional a ${dias} de 30 días por ingreso o egreso en el mes${ESP}.`;
      }
    }
    const real = {};
    let baseSac = 0, sacAcu = 0, sacPagado = 0, sinDias = null;
    if (colSacImpo) {
      // Regla general: el total de cada aporte ya trae el aporte del SAC adentro;
      // lo esperado es alícuota × tope(remuneración sin SAC) + alícuota × base del
      // SAC (SAC imponible, con el tope del SAC si hay días del semestre).
      baseSac = p.suma(leg, period, [colSacImpo]);
      if (baseSac && colDias) {
        const dias = p.suma(leg, period, [colDias]);
        if (dias > 0) baseSac = Math.min(baseSac, centavos((tope * dias) / 360));
      } else if (baseSac > 0) {
        sacPagado = centavos(baseSac);
        sinDias = topeSacSinDias(p, leg, period, tope, colSacImpo);
        baseSac = Math.min(sacPagado, sinDias.mayor);
      }
      if (baseSac) conSac++;
      sacAcu = colsSacAcu.length ? p.suma(leg, period, colsSacAcu) : 0;
      for (const k of ['jub', 'ley', 'os']) real[k] = p.suma(leg, period, colsAp[k]);
    } else {
      // Base sin SAC imponible: regla anterior (se restan los aportes de SAC sólo si cobró el 5845).
      const cobroSac = !!colSacPag && p.suma(leg, period, [colSacPag]) !== 0;
      for (const k of ['jub', 'ley', 'os']) real[k] = p.suma(leg, period, colsAp[k]) - (colsSac[k] && cobroSac ? p.suma(leg, period, [colsSac[k]]) : 0);
      if (cobroSac) conSac++;
    }
    if (rem > 0 || baseSac > 0) conRem++;   // en el aguinaldo pagado aparte, la única base es la del SAC
    const colsAnssal = anssalDe(leg);
    if (colsAnssal.length) real.os += p.suma(leg, period, colsAnssal);
    for (const k of Object.keys(real)) real[k] = centavos(real[k]);
    if (p.entradas(leg, period).some(t => t.imput && t.imput.slice(0, 7) < period)) conRetro++;
    const baseRem = rem > 0 ? Math.min(rem, topeEf) : 0;
    // Obra social: el tope va sobre remuneración + sumas no remunerativas con
    // aporte de obra social; el SAC sobre acuerdos se suma a la base del SAC.
    const baseOs = rem + osExtra > 0 ? Math.min(rem + osExtra, topeEf) : 0;
    // Régimen especial por modalidad y condición SICOSS al último día del mes.
    const tp = tpAl(p, leg, fin, ini);
    let reg = null;
    if (tp) {
      const mod = String(tp.ID_MOD_CONTRAT ?? '').trim();
      if (norm(nombreEnTabla(p.tablas.mod_contrat, 'ID_MOD_CONTRAT', mod)).includes('pasant') || mod === '27') reg = 'pasantia';
      else if (hayCond && norm(nombreEnTabla(p.tablas.cod_condici, 'ID_COD_CONDICI', tp.ID_COD_CONDICI)).includes('jubilad')) reg = 'jubilado';
    }
    if (reg) {
      regimenes[reg] = (regimenes[reg] || 0) + 1;
    }
    const lleva = (k, v) => (reg && !REGIMENES[reg].lleva[k] ? 0 : v);
    const esperadoCon = (sac, topeMes = topeEf) => ({
      jub: lleva('jub', centavos(Math.min(baseRem, topeMes) * ALICUOTAS.jub) + centavos(sac * ALICUOTAS.jub)),
      ley: lleva('ley', centavos(Math.min(baseRem, topeMes) * ALICUOTAS.ley) + centavos(sac * ALICUOTAS.ley)),
      os: lleva('os', centavos(Math.min(baseOs, topeMes) * ALICUOTAS.os) + centavos((sac + sacAcu) * ALICUOTAS.os)),
    });
    const cierraCon = (sac, topeMes) => Object.entries(esperadoCon(sac, topeMes)).every(([k, v]) => Math.abs(centavos(real[k] - v)) <= TOL_PESO);
    let txtSac = '', diasQueCierran = null, sacSinSaber = false;
    if (sinDias && !(reg && !REGIMENES[reg].lleva.jub)) {
      // Lo que se tomó del SAC, despejado de la jubilación: si los tres aportes salen de una misma base posible, falta saber cuál es la que va.
      const tomado = (real.jub - centavos(baseRem * ALICUOTAS.jub)) / ALICUOTAS.jub;
      if (sinDias.mayor > sinDias.menor && sacPagado > sinDias.menor && tomado > sinDias.menor - TOL_PESO / ALICUOTAS.jub && tomado < baseSac + TOL_PESO / ALICUOTAS.jub && cierraCon(tomado)) sacSinSaber = true;
      else if (!cierraCon(baseSac)) {
        for (let d = 1; d <= DIAS_SEMESTRE && !diasQueCierran; d++) if (sinDias.topeDe(d) < sacPagado && cierraCon(sinDias.topeDe(d))) diasQueCierran = d;
        // Un día de diferencia, si no trabajó el semestre entero, es cómo se cuentan los meses (el mismo criterio del 23).
        if (diasQueCierran && sinDias.dias < DIAS_SEMESTRE && Math.abs(diasQueCierran - sinDias.dias) <= TOL_DIAS_SAC) {
          baseSac = sinDias.topeDe(diasQueCierran);
          porUnDia++;
        } else {
          txtSac = (sacPagado > sinDias.mayor ? ` Al SAC de ${fmtNum(sacPagado)} se le puso el tope de ${sinDias.dias} días del semestre (${fmtNum(sinDias.mayor)}).` : '')
            + (diasQueCierran ? ` Lo retenido cierra si el tope del SAC es de ${diasQueCierran} días del semestre: confirmá si tuvo días sin goce o si la fecha de ingreso está bien.` : '');
        }
      }
    }
    const esp = esperadoCon(baseSac);
    const dif = Object.fromEntries(['jub', 'ley', 'os'].map(k => [k, centavos(real[k] - esp[k])]));
    const fila = {
      legajo: leg, rem: centavos(rem), tope, topeEf: centavos(topeEf), baseSac: centavos(baseSac), osExtra: centavos(osExtra),
      real, esp, dif, difTotal: centavos(dif.jub + dif.ley + dif.os), regimen: reg, especifico: !!txtProp,
      alerta: false, obs: '', sugerencia: null,
    };
    // Planos, para la planilla (que lee cada columna por su clave).
    for (const k of ['jub', 'ley', 'os']) Object.assign(fila, { [`real_${k}`]: real[k], [`esp_${k}`]: esp[k], [`dif_${k}`]: dif[k] });
    filas.push(fila);
    if (sacSinSaber) {
      sacIncompleto++;
      const vacio = { jub: null, ley: null, os: null };
      Object.assign(fila, { aviso: true, esp: vacio, dif: vacio, difTotal: null, baseSac: null });
      for (const k of ['jub', 'ley', 'os']) Object.assign(fila, { [`esp_${k}`]: null, [`dif_${k}`]: null });
      fila.obs = `Sin comparar: cobró ${fmtNum(sacPagado)} de SAC y no se sabe qué tope le toca, porque ${sinDias.motivo}. Revisá con el recibo cuántos días del semestre se tomaron.`;
      continue;
    }
    if (Object.values(dif).every(x => Math.abs(x) <= TOL_PESO)) continue;
    fila.alerta = true;
    if (reg) {
      fila.obs = `Difiere de la norma para su régimen: ${REGIMENES[reg].texto} (modalidad ${tp.ID_MOD_CONTRAT}, condición SICOSS ${tp.ID_COD_CONDICI ?? '—'}).${txtProp}`;
      continue;
    }
    if ((rem > 0 || baseSac > 0) && Object.values(real).every(v => v === 0)) {
      const mod = tp ? ` Modalidad ${tp.ID_MOD_CONTRAT} (${nombreEnTabla(p.tablas.mod_contrat, 'ID_MOD_CONTRAT', tp.ID_MOD_CONTRAT) || 'sin nombre'}), situación de revista ${tp.ID_SITUA_REVIS ?? '—'} (${nombreEnTabla(p.tablas.situa_revis, 'ID_SITUA_REVIS', tp.ID_SITUA_REVIS) || 'sin nombre'}), condición SICOSS ${tp.ID_COD_CONDICI ?? '—'}.` : '';
      fila.obs = `Remuneración con aporte y ningún aporte liquidado.${mod} Si es un régimen sin aportes (un director, por ejemplo), revisá que la modalidad y la condición SICOSS estén bien cargadas en Meta4. `
        + 'Si están bien, respondé «Está bien, explicado» en el modo revisión de la corrida. El legajo sigue contando para el color y va a volver a salir el mes que viene: la app todavía no tiene dónde guardarlo para el cliente.';
      continue;
    }
    // Si los tres aportes cierran con el tope de N días, se dice; sigue marcado, porque si corresponde bajarlo es un criterio.
    let diasTope = null;
    for (let d = 29; d > 0 && !diasTope; d--) if ((tope * d) / 30 < baseRem && cierraCon(baseSac, (tope * d) / 30)) diasTope = d;
    const txtTope = diasTope ? ` Meta4 bajó el tope a ${diasTope} de 30 días: los aportes cierran con ${fmtNum(centavos((tope * diasTope) / 30))}. Revisá si corresponde.` : '';
    // Una liquidación final no se cruza con esta regla: queda para mirar a mano.
    const esBaja = tieneBaja(p, leg, ini, fin);
    fila.sugerencia = esBaja || diasQueCierran ? null : 'real';
    fila.obs = `${esBaja ? 'Baja en el mes (liquidación final, revisar a mano). ' : ''}Liquidado distinto de lo esperado en más de 1 peso.${txtTope}${txtProp}${txtSac}`;
  }
  const evaluados = legs.length - sumar([...sinTope.values()].map(x => x.legajos));
  if (legs.length && !evaluados) {
    return noCorrio(period, [...sinTope.values()].map(x => `tope de aportes: ${x.nota}`), { parametrosCliente });
  }
  if (evaluados && !conRem) {
    return noCorrio(period, [`ningún legajo tiene remuneración con aporte mayor que cero en las columnas ${colsRem.join('+')}: no hay base para controlar`], { parametrosCliente });
  }
  for (const [soc, x] of sinTope) {
    notas.push(`No corrió para la sociedad ${soc || 'sin dato'} (${x.legajos} legajo${x.legajos === 1 ? '' : 's'}, fuera del conteo): ${x.nota}.`);
  }
  notas.push(`Tope por mes de pago sobre todo lo pagado en el mes, retroactivo incluido. Remuneración = columnas ${colsRem.join('+')} (total "${t04.map(t => p.nombreTotal(t)).join(' / ')}").`);
  for (const t of otrosTotales.filter(x => x.conValor)) {
    const de = `"${t.nombre}" (columna ${t.col}, ${t.conValor} legajo${t.conValor === 1 ? '' : 's'})`;
    const cuenta = `cierra${t.favor === 1 ? '' : 'n'} con él ${t.favor} legajo${t.favor === 1 ? '' : 's'} y sin él ${t.contra}`;
    notas.push(t.suma ? `La remuneración suma también ${de}: lo suman las fórmulas de la remuneración imponible (${CONC_IMPONIBLE}) y del total de haberes con aporte (${CONC_CON_APORTE}), y donde cambia la cuenta ${cuenta}.`
      : `No se sumó a la remuneración ${de}, aunque lo suman las fórmulas de los conceptos ${CONC_IMPONIBLE} y ${CONC_CON_APORTE}: ${t.favor + t.contra ? `lo liquidado en el mes no lo prueba (donde cambia la cuenta ${cuenta})` : 'en el mes no hay ningún legajo que lo pruebe'}.`);
  }
  if (conSinAporte) {
    notas.push(`En ${conSinAporte} legajo${conSinAporte === 1 ? '' : 's'} esos totales traen conceptos que por el nombre no llevan aporte jubilatorio (${colsSinAporte.join(', ')}): esa parte no se sumó, y si Meta4 la tomó el legajo sale marcado.`);
  }
  notas.push(colSacImpo && !colDias
    ? `Esperado = alícuota × tope(remuneración sin SAC) + alícuota × SAC pagado (columna ${colSacImpo}) hasta su tope, contra el total de cada aporte, que incluye el del SAC. `
      + `Los archivos no traen los días del semestre: el tope del SAC es la mitad del tope del mes${p.tablas.fases_alta
        ? ', y a quien entró o salió en el semestre se le cuentan los días por las fechas, con meses de 30' : ' para todos, porque tampoco traen la fecha de ingreso'}. `
      + 'Una licencia sin goce baja ese tope y acá no se ve. Norma: Ley 24.241, art. 9; la validación legal es de un profesional.'
      + (porUnDia ? ` ${porUnDia} legajo${porUnDia === 1 ? ' cierra' : 's cierran'} con un día más o un día menos y no se marca${porUnDia === 1 ? '' : 'n'}.` : '')
    : colSacImpo
    ? `Esperado = alícuota × tope(remuneración sin SAC) + alícuota × base del SAC (columna ${colSacImpo}, concepto 5820, topeada por tope × días del semestre / 360), contra el total de cada aporte, que incluye el del SAC.`
    : 'La base no tiene SAC imponible (concepto 5820): se usa la regla anterior, que resta los aportes de SAC (4992/4993/4994) sólo si el legajo cobró el 5845.');
  notas.push(`Obra social: tope sobre remuneración + sumas no remunerativas con aporte de obra social (${colsOsExtra.length ? `totales ${tOs.map(t => `"${p.nombreTotal(t)}"`).join(', ')}, columnas ${colsOsExtra.join('+')}` : 'no hay total de decretos o no remunerativos con aporte de obra social'})`
    + (colsSacAcu.length ? `; SAC sobre acuerdos sumado a la base del SAC: ${colsSacAcu.join('+')} (fórmula del concepto ${CONC_OS_SAC})` : '')
    + (colSacImpo && !p.hayFormulas ? '; el paquete no trae las fórmulas vigentes (formulas_vigentes): el SAC sobre acuerdos no se suma a la base del SAC, y no se ve si la remuneración suma otros totales con aporte' : '') + '.');
  {
    const forzado = parametrosCliente.filter(x => x.nombre === 'obra_social_en_dos_columnas')
      .map(x => `${x.valor ? 'se suma' : 'no se suma'} por parámetro (${textoAplica(x)})${ESP}`);
    notas.push(`ANSSAL: ${[notaAnssal, ...forzado].join('; ')}.`);
  }
  // Las mismas condiciones que `NECESIDADES.m4p_aportes.opcionales` (lo que la pantalla avisa antes de correr).
  const notaTp = !p.tablas.hist_tp_empl
    ? ' (el paquete no trae hist_tp_empl, la situación de revista de cada legajo: no se reconocen las pasantías ni los jubilados)'
    : (p.tablas.mod_contrat ? '' : ' (el paquete no trae mod_contrat: las pasantías se reconocen sólo por la modalidad 27, no por el nombre)')
      + (hayCond ? '' : ' (el paquete no trae las condiciones de SICOSS, cod_condici: los jubilados no se reconocen)');
  notas.push(`Regímenes especiales por modalidad y condición SICOSS al ${fin}: ${Object.entries(regimenes).map(([k, v]) => `${v} ${k}`).join(', ') || 'ninguno'}`
    + notaTp + '.');
  if (parametrosCliente.some(x => x.nombre === 'tope_proporcional_ingreso_baja')) notas.push(`Tope proporcional a los días cotizados en el mes de ingreso o egreso${ESP}: ${nProp} legajo${nProp === 1 ? '' : 's'}.`);
  notas.push(`${conRetro} con retroactivo en la paga, ${conSac} con SAC en el mes, ${conOsExtra} con sumas no remunerativas con aporte de obra social.`);
  filas.sort((a, b) => Number(b.alerta) - Number(a.alerta) || Math.abs(b.difTotal) - Math.abs(a.difTotal));
  return { controlId: 'm4p_aportes', period, filas, notas, parametrosCliente,
    sinControlar: legs.length - evaluados + sacIncompleto, legajosAlerta: legajosDeFilas(filas),
    ...(sacIncompleto ? { fueraDeLegajo: [`${sacIncompleto} legajo${sacIncompleto === 1 ? '' : 's'} con SAC sin comparar, porque no se sabe${sacIncompleto === 1 ? '' : 'n'} los días del semestre`],
      ...(sacIncompleto === evaluados ? { sinComparables: true } : {}) } : {}),
    conteos: { evaluados: evaluados - sacIncompleto, alertas: filas.filter(f => f.alerta).length } };
}

// ── 05 Vacaciones pagas contra descontadas ───────────────────────────────────

/**
 * 05 de la v3: los días pagos (3550) del mes y del anterior contra los
 * descontados (450), comparando sólo en los TIPOS DE PAGO donde vive el
 * concepto de días descontados. En jornalizados las vacaciones pagas van en
 * horas en las quincenas y la base no guarda las horas por día de la jornada,
 * así que lo pagado en otros tipos de pago no se compara y se informa.
 */
function runM4pVacacionesCalculo(_primaryRows, _tabRows, mapping) {
  const e = sinPaquete(mapping); if (e) return e;
  const { paquete: p, period } = mapping;
  const { motivos } = evaluarNecesidades('m4p_vacaciones', mapping.carga, p, period);
  if (motivos.length) return noCorrio(period, motivos);

  const cp = p.col('vac_pagos');
  const cd = p.col('vac_desc');
  const ant = mesMas(period, -1);
  // Tipos de pago donde el 450 tiene valor, en todo lo que trae el paquete.
  const tpDesc = new Set();
  for (const t of p.todasLasEntradas()) if (t.cols.get(cd)) tpDesc.add(t.tp);
  const hayTp = hayTipoDePago(p);
  const legs = p.liquidados(period);
  const filas = [];
  let conPago = 0, conRepetidos = 0;
  // El pago del anticipo de vacaciones trae los días sin el importe ni el descuento: son los mismos de la mensual que los descuenta.
  const ci = p.colConcepto(CONC_VACACIONES);
  const colsAnticipo = [...p.conceptos].filter(([, c]) => ANTICIPO_VACACIONES.test(norm(c.NOMBRE_LARGO))).map(([id]) => p.colConcepto(id)).filter(Boolean);
  const esAnticipo = (t) => t.cols.get(cp) && !t.cols.get(cd) && !(ci && t.cols.get(ci)) && colsAnticipo.some(c => t.cols.get(c));
  for (const leg of legs) {
    const todas = [ant, period].map(m => p.entradas(leg, m));
    if (!todas[1].some(t => t.cols.get(cp))) continue;     // sin vacaciones pagas en el mes
    conPago++;
    // Cada pago que descuenta explica un solo anticipo, pagado antes en el mismo mes o en el anterior: el segundo es otro pago de vacaciones.
    // El que se anuló no se saca: ya se compensa con su anulación.
    const seAnulo = (t) => todas.flat().some(o => Math.abs((o.cols.get(cp) || 0) + t.cols.get(cp)) <= TOL_IGUAL);
    const explicados = new Set(), repetidos = new Set();
    todas.forEach((delMes, k) => delMes.filter(t => esAnticipo(t) && !seAnulo(t)).forEach(t => {
      const suyo = todas.slice(k).flat().find(o => !explicados.has(o) && o.cols.get(cd) && o.pago >= t.pago && Math.abs((o.cols.get(cp) || 0) - t.cols.get(cp)) <= TOL_IGUAL);
      if (suyo) { explicados.add(suyo); repetidos.add(t); }
    }));
    const ents = todas.flat().filter(t => !repetidos.has(t));
    if (repetidos.size) conRepetidos++;
    const pag = sumar(ents.filter(t => tpDesc.has(t.tp)).map(t => t.cols.get(cp) || 0));
    const fuera = sumar(ents.filter(t => !tpDesc.has(t.tp)).map(t => t.cols.get(cp) || 0));
    const des = sumar(ents.map(t => Math.abs(t.cols.get(cd) || 0)));
    const saldo = pag - des;
    // Los días descontados se suman sin signo porque cada base los guarda con el
    // suyo. Si un mismo legajo tiene de los dos signos puede ser una anulación,
    // pero no está confirmado que Meta4 la guarde así: se avisa, no se decide.
    const desConSigno = Math.abs(sumar(ents.map(t => t.cols.get(cd) || 0)));
    const opuestos = Math.abs(des - desConSigno) > TOL_IGUAL;
    const txtOpuestos = `Hay días descontados con signos opuestos en pagas distintas: puede ser una anulación, y no se pudo confirmar. Si lo es, los descontados son ${cant(desConSigno)} y el saldo ${cant(pag - desConSigno)}`;
    const fila = { legajo: leg, pag, des, fuera, saldo, alerta: false, noComparable: false, obs: '', sugerencia: null };
    if (pag === 0 && des === 0) {
      fila.noComparable = true;
      fila.obs = 'No comparable: todo lo pagado está en tipos de pago donde la base no descuenta días (jornalizado)';
    } else if (Math.abs(saldo) > TOL_IGUAL) {
      fila.alerta = true;
      fila.obs = `Días pagos y descontados distintos entre el mes anterior y este, en los tipos de pago donde se descuentan días${fuera ? ` (además ${cant(fuera)} unidades pagas en otros tipos de pago, que no se comparan)` : ''}`;
      if (opuestos) {
        fila.obs += `. ${txtOpuestos}`;
        if (Math.abs(pag - desConSigno) <= TOL_IGUAL) fila.sugerencia = 'explicado';
      }
    } else if (opuestos) {
      fila.aviso = true;
      fila.obs = txtOpuestos;
    }
    filas.push(fila);
  }
  const porConfirmar = filas.filter(f => f.aviso).length;
  filas.sort((a, b) => Number(b.alerta) - Number(a.alerta) || Number(!!b.aviso) - Number(!!a.aviso) || Math.abs(b.saldo) - Math.abs(a.saldo));
  const noComparables = filas.filter(f => f.noComparable).length;
  const base = { controlId: 'm4p_vacaciones', period, mesAnterior: ant, columnas: { pagos: cp, descontados: cd },
    filas, liquidados: legs.length, conPago, noComparables, notas: contexto(p), parametrosCliente: [] };
  if (!conPago) {
    return { ...base, filas: [], conteos: { evaluados: 0, alertas: 0 },
      sinMovimientos: legs.length > 0 && !legs.some(l => p.entradas(l, period).some(t => t.cols.get(cd))),
      sinDato: `sin vacaciones pagas en el mes (${legs.length} legajos liquidados).` };
  }
  base.notas.push(`Se compara ${cp} (concepto 3550) contra ${cd} (450) del mes y el anterior, sólo en los tipos de pago donde el 450 tiene valor en lo que trae el paquete (${[...tpDesc].filter(Boolean).sort().join(', ') || 'ninguno'}). `
    + 'No se pasan horas a días: [FALTA: la base no guarda las horas por día de la jornada].');
  if (!hayTp) base.notas.push('El acumulado no trae el tipo de pago (tp_pago): se compara todo junto, como si fuera un solo tipo de pago.');
  if (conRepetidos) base.notas.push(`${conRepetidos} legajo${conRepetidos === 1 ? ' tiene' : 's tienen'} los mismos días de vacaciones en el pago del anticipo y en el que los descuenta: se cuentan una sola vez.`);
  if (noComparables) base.notas.push(`${noComparables} legajo${noComparables === 1 ? '' : 's'} no comparable${noComparables === 1 ? '' : 's'} (pagadas sólo en tipos de pago donde la base no descuenta días).`);
  if (porConfirmar) base.fueraDeLegajo = [`${porConfirmar} legajo${porConfirmar === 1 ? '' : 's'} con días de vacaciones descontados y devueltos: puede ser una anulación, y no se pudo confirmar`];
  return { ...base, legajosAlerta: legajosDeFilas(filas), conteos: { evaluados: conPago - noComparables, alertas: filas.filter(f => f.alerta).length } };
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

/**
 * CBU del dato de pago y de dónde sale (`_c06_cbu`): el campo CBU (uno de puros
 * ceros es vacío); si está vacío y el número de cuenta es un CBU válido de 22
 * dígitos, ése; con `cbu_en_numero_de_cuenta`, el número de cuenta de 26
 * caracteres trae un cero, el primer bloque (8), tres ceros y el segundo (14).
 */
function cbuDe(r, cbuEnCuenta) {
  let cbu = String(r.CBU ?? '').trim();
  if (cbu && /^0+$/.test(cbu)) cbu = '';
  if (cbu) return { cbu, origen: 'campo CBU' };
  const nc = String(r.NUM_CUENTA ?? '').trim();
  if (nc.length === 22 && cbuValido(nc)) return { cbu: nc, origen: 'número de cuenta' };
  if (cbuEnCuenta && /^\d{26}$/.test(nc)) {
    const cand = nc.slice(1, 9) + nc.slice(12);
    if (nc[0] === '0' && nc.slice(9, 12) === '000' && cbuValido(cand)) return { cbu: cand, origen: 'número de cuenta (formato del cliente)' };
  }
  return { cbu: '', origen: '' };
}
/** Sin banco: vacío o código 0 (en Meta4, "Efectivo / Cheque" o "Depósito"). */
const sinBanco = (b) => { const s = String(b ?? '').trim(); return !s || (/^\d+$/.test(s) && Number(s) === 0); };
/** 06: un código de banco propio de la base se traduce a la entidad de la mayoría de sus cuentas (≥ 60 % y ≥ 3). */
const MAYORIA_BANCO = 0.6;

/**
 * 06: el mismo CBU o el mismo CUIL en dos legajos (D-180). Una persona con dos
 * legajos (pluriempleo, reingreso) repite las dos cosas y está bien: lo que se
 * marca es la misma cuenta en personas distintas, y el mismo CUIL cobrando dos
 * veces en la misma empresa. Se mira a quien cobró en el mes contra todos los
 * datos de pago vigentes, también los de quien no cobró.
 *
 * @param {Map<string, Set<string>>} cbus - legajo → sus CBU vigentes al cierre del mes
 * @returns {{ hallazgos: { leg, cbu, sugerencia, obs }[], mismaPersona: number, hayCuil: boolean }}
 */
function repetidosBancarios(p, period, legs, cbus) {
  const cuil = new Map();
  for (const r of p.tablas.empleados || []) {
    const c = String(r.CUIL ?? '').replace(/\D/g, '');
    if (c.length === 11 && !/^0+$/.test(c)) cuil.set(p.keyFn(r.ID_EMPLEADO), c);
  }
  const agrupar = (pares) => {
    const m = new Map();
    for (const [k, leg] of pares) { if (!m.has(k)) m.set(k, new Set()); m.get(k).add(leg); }
    return [...m].filter(([, ls]) => ls.size > 1);
  };
  const cobro = new Set(legs);
  const lista = (ls) => ls.map(l => `${l}${cobro.has(l) ? '' : ' (no cobró en el mes)'}`).join(', ');
  const hallazgos = [];
  const mismaPersona = new Set();
  for (const [cbu, ls] of agrupar([...cbus].flatMap(([leg, xs]) => [...xs].map(c => [c, leg])))) {
    for (const leg of ls) {
      if (!cobro.has(leg)) continue;
      const otros = [...ls].filter(o => o !== leg && !(cuil.has(leg) && cuil.get(o) === cuil.get(leg))).sort();
      if (!otros.length) { mismaPersona.add(leg); continue; }
      const seSabe = cuil.has(leg) && otros.every(o => cuil.has(o));
      hallazgos.push({ leg, cbu, sugerencia: seSabe ? 'real' : null,
        obs: `El mismo CBU está en ${otros.length === 1 ? 'el legajo' : 'los legajos'} ${lista(otros)}, ${seSabe ? 'con otro CUIL: son personas distintas con la misma cuenta' : 'y no se pudo ver si es la misma persona (falta el CUIL)'}. Confirmar la cuenta con el empleado.` });
    }
  }
  for (const [, ls] of agrupar(legs.filter(l => cuil.has(l)).map(l => [cuil.get(l), l]))) {
    for (const leg of ls) {
      const lugar = (l) => `${p.sociedad.get(l) ?? ''}|${p.empresaDe(l, period) ?? ''}`;
      const otros = [...ls].filter(o => o !== leg && lugar(o) === lugar(leg)).sort();
      if (!otros.length) { mismaPersona.add(leg); continue; }
      hallazgos.push({ leg, cbu: '', sugerencia: null,
        obs: `El mismo CUIL cobró en el mes con otro legajo de la misma empresa (${otros.join(', ')}): puede ser una persona con dos puestos, o un pago duplicado.` });
    }
  }
  return { hallazgos, mismaPersona: mismaPersona.size, hayCuil: cuil.size > 0 };
}

function runM4pBancariosCalculo(_primaryRows, _tabRows, mapping) {
  const e = sinPaquete(mapping); if (e) return e;
  const { paquete: p, period } = mapping;
  const { motivos } = evaluarNecesidades('m4p_bancarios', mapping.carga, p, period);
  if (motivos.length) return noCorrio(period, motivos);

  const parametrosCliente = [];
  const formas = new Map((p.tablas.formas_pago || []).map(r => [String(r.ID_FORMA_PAGO ?? '').trim(), String(r.N_FORMA_PAGO ?? '').trim()]));
  const bancos = new Map((p.tablas.bancos || []).map(r => [String(r.ID_BANCO ?? '').trim(), String(r.N_BANCO ?? '').trim()]));
  const nombreBanco = (b) => bancos.get(b) || (p.tablas.bancos ? 'no está en la tabla de bancos' : 'sin nombre: el paquete no trae la tabla de bancos');
  // ID_BANCO y NUM_CUENTA no son obligatorias en datos_pago: si no vinieron, lo
  // que depende de ellas no se controla (y se dice), no se toma como vacío.
  const hayBanco = tieneColumna(p, 'datos_pago', 'ID_BANCO');
  const hayCuenta = tieneColumna(p, 'datos_pago', 'NUM_CUENTA');

  // El neto de cada legajo: el 9000, o el concepto del parámetro de su empresa
  // (neto_por_concepto), igual que en el 01 y el 17.
  const colNetoDe = (leg) => {
    const c = p.usarParam('neto_por_concepto', parametrosCliente, leg, period);
    return c !== null ? p.colConcepto(c) : p.col('neto');
  };
  const fin = ultimoDia(period);
  const ini = primerDia(period);
  const legs = p.liquidados(period);
  const legSet = new Set(legs);
  const vig = new Map();
  const cbus = new Map();                // todos los legajos con dato vigente, hayan cobrado o no
  for (const r of p.tablas.datos_pago || []) {
    const leg = p.keyFn(r.ID_EMPLEADO);
    // Vigente al cierre del mes: una fila que terminó después (el CBU cambió más tarde) es la que se usó para pagarlo.
    const hasta = fechaPaquete(r.FEC_FIN);
    if (hasta && hasta < fin) continue;
    const desde = fechaPaquete(r.FEC_INICIO);
    if (desde && desde > fin) continue;
    const { cbu } = cbuDe(r, p.param('cbu_en_numero_de_cuenta', leg, period));
    if (cbu && cbuValido(cbu)) { if (!cbus.has(leg)) cbus.set(leg, new Set()); cbus.get(leg).add(cbu); }
    if (!legSet.has(leg)) continue;
    if (!vig.has(leg)) vig.set(leg, []);
    vig.get(leg).push(r);
  }
  // Entidad del CBU que corresponde a cada código de banco del maestro: el mismo
  // número, o la de la mayoría de sus cuentas en toda la tabla.
  // Los parámetros van por la empresa de cada legajo (norma → cliente → empresa).
  const pNcDe = (leg) => p.param('cbu_en_numero_de_cuenta', leg, period);
  const porBanco = new Map();
  for (const r of p.tablas.datos_pago || []) {
    const { cbu } = cbuDe(r, pNcDe(p.keyFn(r.ID_EMPLEADO)));
    const b = String(r.ID_BANCO ?? '').trim();
    if (cbu && cbuValido(cbu) && !sinBanco(b)) {
      if (!porBanco.has(b)) porBanco.set(b, new Map());
      const m = porBanco.get(b);
      m.set(cbu.slice(0, 3), (m.get(cbu.slice(0, 3)) || 0) + 1);
    }
  }
  const mapa = new Map();
  for (const [b, m] of porBanco) {
    const [ent, n] = [...m.entries()].sort((x, y) => y[1] - x[1])[0];
    const tot = sumar([...m.values()]);
    if (n >= 3 && n / tot >= MAYORIA_BANCO) mapa.set(b, ent);
  }
  const coincide = (b, ent) => (/^\d+$/.test(b) && Number(b) === Number(ent)) || mapa.get(b) === ent;
  const par = [];
  for (const l of legs) for (const r of vig.get(l) || []) {
    if (!hayBanco) break;
    const { cbu } = cbuDe(r, pNcDe(l));
    const b = String(r.ID_BANCO ?? '').trim();
    if (norm(formas.get(String(r.ID_FORMA_PAGO ?? '').trim()) || '').includes('transfer') && cbu && cbuValido(cbu) && !sinBanco(b)) par.push(coincide(b, cbu.slice(0, 3)));
  }
  const pctCoinc = par.length ? Math.round((par.filter(Boolean).length / par.length) * 10000) / 100 : null;

  const tieneFechaModif = tieneColumna(p, 'datos_pago', 'FEC_ULT_ACTUALIZAC');
  const filas = [];
  let nCbuCuenta = 0, nCruce = 0, nCruzados = 0, cambios = 0, ingresos = 0;
  const hallazgo = (base, sugerencia, obs, extra = {}) => filas.push({ ...base, alerta: true, sugerencia, obs, ...extra });
  // Sin CBU en un cliente donde el banco acredita por CUIL (parámetro): no frena el pago, así que sale un aviso y no
  // un legajo para revisar por cada uno (D-177). La cuenta sueldo por número sí se sigue contando: tiene
  // excepciones, y sólo las conoce el navegador donde se cargaron.
  const cobranPorCuil = new Set();
  // En Axton el dato de pago sale de las columnas Banco y CBU del Tabulado: si a casi toda la nómina le faltan, es el
  // reporte, y va un aviso en vez de un legajo para revisar por cada uno (D-201).
  const sinDato = legs.filter(l => !(vig.get(l) || []).length);
  const sinDatoEnElReporte = mapping.carga?.sistema === 'axton' && faltaEnElReporte(sinDato.length, legs.length);
  // …o del Listado de Acreditación, que no nombra a quien no tiene nada que cobrar.
  const delListado = !!p.tablas.datos_pago?.some(r => r.DEL_LISTADO);
  for (const leg of legs) {
    const colNeto = colNetoDe(leg);
    const neto = colNeto ? centavos(p.suma(leg, period, [colNeto])) : null;
    const datos = vig.get(leg) || [];
    const pNc = p.usarParam('cbu_en_numero_de_cuenta', parametrosCliente, leg, period);
    const pCuil = p.usarParam('acredita_por_cuil', parametrosCliente, leg, period);
    const pCs = p.usarParam('cuenta_sueldo_por_numero', parametrosCliente, leg, period);
    const excepciones = pCs ? p.param('cuenta_sueldo_excepciones', leg, period).map(x => p.keyFn(x)) : [];
    const exceptuado = excepciones.includes(leg);
    if (excepciones.length) p.usarParam('cuenta_sueldo_excepciones', parametrosCliente, leg, period);
    const motivoExcep = p.paramsDe(leg, period).motivos.cuenta_sueldo_excepciones;
    const cruzar = hayBanco && p.usarParam('banco_maestro_es_pagador', parametrosCliente, leg, period);
    if (!datos.length) {
      const nadaQueCobrar = delListado && neto !== null && neto <= 0;
      if (!sinDatoEnElReporte) {
        filas.push({ legajo: leg, forma: '', nombreForma: '', cbu: '', banco: '', neto, alerta: !nadaQueCobrar, sugerencia: nadaQueCobrar ? null : 'real',
          obs: nadaQueCobrar ? '' : delListado ? 'No está en el Listado de Acreditación y tiene neto a cobrar' : 'Sin dato de pago vigente' });
      }
      continue;
    }
    for (const r of datos) {
      const fp = String(r.ID_FORMA_PAGO ?? '').trim();
      const nom = formas.get(fp) || '';
      const { cbu, origen } = cbuDe(r, pNc);
      if (cbu && origen !== 'campo CBU') nCbuCuenta++;
      const b = String(r.ID_BANCO ?? '').trim();
      const nc = String(r.NUM_CUENTA ?? '').trim();
      // Sin la columna ID_BANCO no se sabe si falta el banco: no se marca como vacío.
      const sb = hayBanco && sinBanco(b);
      const delBanco = hayBanco ? ` del banco ${b} (${nombreBanco(b)})` : '';
      // El CBU no se muestra entero en la pantalla: alcanza con los últimos 4 para ubicarlo.
      const base = { legajo: leg, forma: fp, nombreForma: nom, cbu, banco: b, neto };
      if (fp === '' || fp === '0' || norm(nom).includes('desconoc') || !formas.has(fp)) {
        hallazgo(base, 'real', `Forma de pago "${fp}" incorrecta o no configurada${formas.has(fp) ? '' : ' (no está en formas de pago)'}`);
      } else if (norm(nom).includes('transfer')) {
        if (!cbu) {
          if (pNc && nc.length >= 22) {
            hallazgo(base, 'real', `Forma de pago por transferencia: el número de cuenta (${nc.length} caracteres) no da un CBU válido con el formato del cliente (CBU dentro del número de cuenta${ESP})`, { especifico: true });
          } else if (pCuil && !exceptuado) {
            cobranPorCuil.add(leg);
            hallazgo(base, 'explicado', `Transferencia sin CBU${sb ? ' ni banco' : ''}: el banco acredita por CUIL${ESP}, no es un error de pago; falta cargar el CBU para migrar`, { especifico: true, alerta: false });
          } else if (pCs && !sb && nc && exceptuado) {
            hallazgo(base, 'real', `Transferencia sin CBU: cuenta sueldo${delBanco}, pero el legajo está en las excepciones del cliente (cuenta_sueldo_excepciones${ESP}): la cuenta sueldo por número no lo explica${motivoExcep ? ` (${motivoExcep})` : ''}`, { especifico: true });
          } else if (pCs && !sb && nc) {
            hallazgo(base, 'explicado', `Transferencia sin CBU: cuenta sueldo${delBanco} que se acredita por número de cuenta${ESP}; falta cargar el CBU para migrar`, { especifico: true });
          } else {
            hallazgo(base, 'real', `Forma de pago por transferencia sin CBU${sb ? ' y sin banco en el maestro' : nc || !hayCuenta ? '' : ' ni número de cuenta'}`);
          }
        } else if (!cbuValido(cbu)) {
          hallazgo(base, 'real', `CBU con largo, caracteres o dígito verificador inválido${origen !== 'campo CBU' ? ` (tomado del ${origen})` : ''}`);
        } else if (sb && !pCuil) {
          hallazgo(base, 'real', `Transferencia con CBU de la entidad ${cbu.slice(0, 3)} y sin banco en el maestro: la acreditación puede salir fuera del archivo del banco`);
        } else if (cruzar && (nCruzados++, !coincide(b, cbu.slice(0, 3)))) {
          nCruce++;
          hallazgo(base, null, `Banco del maestro ${b} (${nombreBanco(b)}) distinto de la entidad del CBU (${cbu.slice(0, 3)}); el cruce lo pide el cliente (banco_maestro_es_pagador${ESP})`, { especifico: true });
        } else {
          filas.push({ ...base, alerta: false, sugerencia: null, obs: '' });
        }
      } else {
        filas.push({ ...base, alerta: false, sugerencia: null, obs: '' });
      }
    }
    // Cambios del dato de pago: la tabla pisa el dato sin historia, se ve sólo
    // por la fecha de última modificación. No cuenta la primera carga de quien
    // ingresó en el mes (v3).
    if (tieneFechaModif) {
      if (tieneAlta(p, leg, ini, fin)) {
        if (datos.some(r => (fechaPaquete(r.FEC_ULT_ACTUALIZAC) || '') >= ini)) ingresos++;
        continue;
      }
      for (const r of datos) {
        const fu = fechaPaquete(r.FEC_ULT_ACTUALIZAC);
        if (entre(fu, ini, fin)) {
          cambios++;
          const fp = String(r.ID_FORMA_PAGO ?? '').trim();
          const { cbu } = cbuDe(r, pNc);
          filas.push({ legajo: leg, forma: fp, nombreForma: formas.get(fp) || '', cbu, banco: String(r.ID_BANCO ?? '').trim(), neto,
            alerta: true, sugerencia: null, cambio: true,
            obs: r.DEL_LISTADO ? `Cuenta nueva (termina en ${cbu.slice(-4)}): la última vez que cobró no estaba. Confirmar el cambio con el empleado por otro canal`
              : `Dato de pago modificado el ${fu} (la tabla pisa el dato sin historia): confirmar el cambio con el empleado por otro canal` });
        }
      }
    }
  }
  const repetidos = repetidosBancarios(p, period, legs, cbus);
  for (const h of repetidos.hallazgos) {
    const r = (vig.get(h.leg) || []).find(x => !h.cbu || cbuDe(x, pNcDe(h.leg)).cbu === h.cbu);
    const fp = String(r?.ID_FORMA_PAGO ?? '').trim();
    const colNeto = colNetoDe(h.leg);
    filas.push({ legajo: h.leg, forma: fp, nombreForma: formas.get(fp) || '', cbu: h.cbu, banco: String(r?.ID_BANCO ?? '').trim(),
      neto: colNeto ? centavos(p.suma(h.leg, period, [colNeto])) : null, alerta: true, sugerencia: h.sugerencia, repetido: h.cbu ? 'cbu' : 'cuil', obs: h.obs });
  }
  const fueraDeLegajo = [];
  if (cobranPorCuil.size) {
    const cuantos = `${cobranPorCuil.size} legajo${cobranPorCuil.size === 1 ? '' : 's'}`;
    filas.push({ legajo: '', quien: 'Sin CBU, se acredita por CUIL', forma: '', nombreForma: '', cbu: '', banco: '', neto: null, alerta: false, aviso: true, sugerencia: null, especifico: true,
      obs: `${cuantos} con transferencia y sin CBU cargado: el banco acredita por CUIL${ESP}, así que no frena el pago. Falta cargar el CBU antes de migrar. Cada uno está en la lista, con su observación.` });
    fueraDeLegajo.push(`${cuantos} sin CBU que el banco acredita por CUIL (falta cargarlo para migrar)`);
  }
  if (sinDatoEnElReporte) {
    const cuantos = `${sinDato.length} de ${legs.length} legajos`;
    filas.push({ legajo: '', quien: cuantos, forma: '', nombreForma: '', cbu: '', banco: '', neto: null, alerta: false, aviso: true, sinComprobar: true, sugerencia: null,
      obs: delListado ? `${cuantos} no están en el Listado de Acreditación. No se marca legajo por legajo: fijate si falta subir otro listado.`
        : `${cuantos} sin banco ni CBU: el Tabulado trae las columnas vacías. No se marca legajo por legajo: volvé a bajarlo con esos datos.` });
    fueraDeLegajo.push(delListado ? `${cuantos} que no están en el Listado de Acreditación (no se pudieron controlar)` : `${cuantos} sin banco ni CBU en el Tabulado (no se pudieron controlar)`);
  }
  filas.sort((a, b) => Number(b.alerta) - Number(a.alerta) || Number(!!b.aviso) - Number(!!a.aviso) || String(a.legajo).localeCompare(String(b.legajo)));
  const conAlerta = new Set(filas.filter(f => f.alerta).map(f => f.legajo));
  const notas = contexto(p);
  notas.push(`Mismo CBU en dos legajos: se compara a quien cobró en el mes contra todos los datos de pago vigentes. ${repetidos.hayCuil
    ? `Mismo CUIL: entre los que cobraron. ${repetidos.mismaPersona} legajo${repetidos.mismaPersona === 1 ? '' : 's'} repite${repetidos.mismaPersona === 1 ? '' : 'n'} CBU o CUIL porque son la misma persona con más de un legajo: no se marca${repetidos.mismaPersona === 1 ? '' : 'n'}.`
    : 'El paquete no trae el CUIL (tabla empleados): no se controla el CUIL repetido.'}`);
  notas.push(`Exige CBU la forma de pago cuyo nombre dice "transferencia"; un CBU de sólo ceros cuenta como vacío y un CBU válido cargado en el número de cuenta se acepta (${nCbuCuenta} datos de pago).`);
  const pedidos = parametrosCliente.filter(x => x.nombre === 'banco_maestro_es_pagador');
  if (!hayBanco) {
    notas.push('El paquete no trae el banco del maestro (columna ID_BANCO de datos_pago): no se controla la transferencia con CBU y sin banco, ni el cruce del banco con la entidad del CBU.');
  } else if (!pedidos.length) {
    notas.push(`Banco contra entidad del CBU: no se cruza (parámetro banco_maestro_es_pagador en "no", el valor por defecto: el banco del maestro puede ser el banco pagador de la empresa)${pctCoinc !== null ? `; como dato, coinciden en el ${pctCoinc} % de las transferencias` : ''}.`);
  } else {
    const donde = pedidos.map(textoAplica).join('; ');
    const propios = [...mapa].filter(([k, v]) => !(/^\d+$/.test(k) && Number(k) === Number(v))).sort().map(([k, v]) => `${k}→${v}`).join(', ');
    notas.push(!nCruzados
      ? `Banco contra entidad del CBU: se pide cruzar (banco_maestro_es_pagador${ESP}, ${donde}) pero no hay transferencias con banco y CBU válido para cruzar.`
      : `Banco contra entidad del CBU (3 primeros dígitos), cruce pedido por el cliente (banco_maestro_es_pagador${ESP}, ${donde}): ${nCruzados} transferencias cruzadas, ${nCruce} distintas${pctCoinc !== null ? `; en todas las transferencias coinciden en el ${pctCoinc} %` : ''}.${propios ? ` Códigos de banco propios de la base, traducidos por la mayoría de sus cuentas: ${propios}.` : ''}`);
  }
  if (!hayCuenta) notas.push('El paquete no trae el número de cuenta (columna NUM_CUENTA de datos_pago): no se puede leer un CBU cargado ahí ni reconocer una cuenta sueldo por número.');
  notas.push(tieneFechaModif
    ? `Cambios de dato de pago por fecha de última modificación: ${cambios}; no se cuentan ${ingresos} ingresos del mes (primera carga).`
    : 'El paquete no trae la fecha de última modificación de los datos de pago (FEC_ULT_ACTUALIZAC): no se pueden ver los cambios de CBU del mes.');
  return {
    controlId: 'm4p_bancarios', period, filas, notas, parametrosCliente, fueraDeLegajo, legajosAlerta: [...conAlerta].map(String),
    conteos: { evaluados: legs.length, alertas: conAlerta.size },
  };
}

// ── 07 Dotación ──────────────────────────────────────────────────────────────

/**
 * 07 de la v3. Cambios: la empresa del legajo es la fila de la historia de
 * empresas vigente al ÚLTIMO DÍA DEL MES DE IMPUTACIÓN del pago (no a la fecha
 * de pago), y "alta del mes" es quien ingresó después del cierre de la
 * liquidación del mes anterior.
 */
function runM4pDotacionCalculo(_primaryRows, _tabRows, mapping) {
  const e = sinPaquete(mapping); if (e) return e;
  const { paquete: p, period } = mapping;
  const { motivos } = evaluarNecesidades('m4p_dotacion', mapping.carga, p, period);
  if (motivos.length) return noCorrio(period, motivos);

  const ant = mesMas(period, -1);
  const iniAnt = primerDia(ant), finAnt = ultimoDia(ant);
  const ini = primerDia(period), fin = ultimoDia(period);
  const notas = contexto(p);

  // Liquidados de un mes en las empresas elegidas, con la empresa a fin del mes
  // de imputación (`_c07_liquidados`). Los pagos salen de lo que pasó el corte y
  // de lo que quedó afuera (entra quien cobró antes de que empezara su fila). Con
  // corte del portero, lo de afuera y la historia salen de las tablas de toda la
  // base (`netos_base`, `hist_empresas_base`).
  // La misma cuenta que usa la pantalla para avisar antes de correr (`historiaDotacion`).
  const { conBase, empresasCorte, porImputacion, tablaHist } = historiaDotacion(p);
  const historia = conBase ? p.histEmpBase : p.histEmp;
  function liquidadosPorImputacion(mes) {
    const pagos = new Map();          // legajo → [{ sociedad, imput }]
    const delCorte = new Set(p.liquidados(mes));
    const add = (leg, t) => { if (!pagos.has(leg)) pagos.set(leg, []); pagos.get(leg).push({ sociedad: t.sociedad || p.sociedad.get(leg) || null, imput: t.imput || t.pago }); };
    for (const leg of delCorte) for (const t of p.entradas(leg, mes)) add(leg, t);
    for (const leg of p.legajosFuera(mes)) for (const t of p.entradasFuera(leg, mes)) add(leg, t);
    if (conBase) for (const [leg, filas] of p.netosBase?.get(mes) || []) for (const r of filas) add(leg, r);
    const out = new Set();
    for (const [leg, ps] of pagos) {
      // Manda el pago de imputación más reciente: un retroactivo viejo no lo cambia de empresa.
      const { sociedad: soc, imput } = ps.reduce((a, b) => (b.imput > a.imput ? b : a));
      const dia = ultimoDia(imput.slice(0, 7));
      const empresa = (historia.get(leg) || []).length ? (() => {
        let ult = null;
        for (const h of historia.get(leg)) {
          if (soc && h.sociedad && h.sociedad !== soc) continue;
          if (h.inicio && h.inicio <= dia) ult = h;
        }
        return ult ? ult.empresa : undefined;
      })() : undefined;
      if (empresa !== undefined) { if (empresasCorte.includes(empresa)) out.add(leg); }
      else if (delCorte.has(leg)) out.add(leg);       // sin fila: queda el corte a la fecha de pago
    }
    return out;
  }
  let lAnt, lAct;
  if (porImputacion) {
    lAnt = liquidadosPorImputacion(ant);
    lAct = liquidadosPorImputacion(period);
    const viejoAnt = new Set(p.liquidados(ant)), viejoAct = new Set(p.liquidados(period));
    const cambian = [...lAnt].filter(l => !viejoAnt.has(l)).length + [...viejoAnt].filter(l => !lAnt.has(l)).length
      + [...lAct].filter(l => !viejoAct.has(l)).length + [...viejoAct].filter(l => !lAct.has(l)).length;
    notas.push(`Empresa del legajo = fila de la historia de empresas vigente al último día del mes de imputación del pago${conBase ? ' (historia de toda la base, hist_empresas_base; pagos fuera del corte de netos_base)' : ''}; cambia la cuenta de ${cambian} legajo-mes respecto del corte por fecha de pago.`
      + (conBase && !p.netosBase ? ' El paquete no trae netos_base: no entra quien cobró en otra empresa antes de que empezara su fila.' : '')
      + (historiaTraeSociedad(p, tablaHist) ? '' : ` La historia de empresas del paquete no trae la sociedad (ID_SOCIEDAD en ${tablaHist}): un mismo número de legajo en dos sociedades no se puede separar.`));
  } else {
    lAnt = new Set(p.liquidados(ant));
    lAct = new Set(p.liquidados(period));
    notas.push(!p.baseEntera
      ? `La extracción vino filtrada por la empresa ${p.empresaExtraccion} y el paquete no trae la historia de empresas de toda la base (hist_empresas_base): la empresa del legajo es la del corte del portero (a la fecha de pago), criterio anterior.`
      : 'Todas las empresas de la base juntas.');
  }

  // Cierre de la liquidación del mes anterior: la última fecha en que cobró más de
  // la mitad de los legajos que no egresaron ese mes. Una final o un anticipo
  // sueltos a fin de mes no lo corren. Si ninguna fecha junta a la mayoría, el último pago.
  const activosAnt = p.liquidados(ant).filter(l => !egreso(p, l, iniAnt, finAnt));
  const cobraronEl = new Map();      // fecha de pago → cuántos legajos cobraron
  for (const l of activosAnt) for (const f of new Set(p.entradas(l, ant).map(t => t.pago))) cobraronEl.set(f, (cobraronEl.get(f) || 0) + 1);
  const fechasAnt = [...cobraronEl.keys()].sort();
  const cierreAnt = fechasAnt.filter(f => cobraronEl.get(f) * 2 > activosAnt.length).at(-1) ?? fechasAnt.at(-1) ?? null;
  const desdeAlta = cierreAnt && cierreAnt < ini ? diaMas(cierreAnt, 1) : ini;

  const bajasAnt = [...lAnt].filter(l => egreso(p, l, iniAnt, finAnt)).sort();
  // Un ingreso posterior al cierre del mes anterior que igual cobró ese mes (y
  // no egresó) ya está en la dotación anterior; quien egresó el mes anterior y
  // reingresó sí es alta.
  const sigue = new Set([...lAnt].filter(l => !bajasAnt.includes(l)));
  const altasAct = [...lAct].filter(l => tieneAlta(p, l, desdeAlta, fin) && !sigue.has(l)).sort();
  const altasTardias = altasAct.filter(l => !tieneAlta(p, l, ini, fin));
  const bajasAct = [...lAct].filter(l => egreso(p, l, ini, fin)).sort();
  // Pases entre empresas de la misma base: la fila de la historia de empresas
  // empieza o termina en el mes. Con corte por empresa, sólo las filas de las
  // empresas elegidas: una fila cerrada en otra empresa no es un pase que sale de ésta.
  const he = (leg) => (p.histEmp.get(leg) || [])
    .filter(h => p.empresasSel.length === 0 || p.empresasSel.includes(h.empresa));
  const entra = (l) => he(l).some(h => entre(h.inicio, ini, fin));
  const sale = (l) => he(l).some(h => entre(h.fin, iniAnt, fin));

  const esperado = new Set([...sigue, ...altasAct]);
  const faltan = [...esperado].filter(l => !lAct.has(l)).sort();
  const sobran = [...lAct].filter(l => !esperado.has(l)).sort();
  const pasesIn = sobran.filter(entra);
  // Una baja del mes sin liquidación final no es un pase: Meta4 cierra la fila de empresa
  // el día de la baja (la mayoría de las bajas la tiene cerrada), y sin esto la baja se
  // escondía como "pase a otra empresa" y la cuenta cuadraba.
  const bajaSinLiquidar = (l) => egreso(p, l, ini, fin);
  const bajasSinLiq = faltan.filter(bajaSinLiquidar);
  // Quien tiene otra fila que sigue abierta en estas empresas no se fue a ninguna: Meta4 cierra y
  // vuelve a abrir la fila en una baja con reingreso, y no haber cobrado es el hallazgo. Con una
  // baja en el mes tampoco se da por pase, salvo que haya cobrado este mes en la otra empresa.
  const sigueAca = (l) => he(l).some(h => h.inicio && h.inicio <= fin && (!h.fin || h.fin > fin));
  // Quien cobró algo en el mes, aunque sea en otra empresa de la base, no está sin liquidar.
  const cobraron = new Set([...lAct, ...p.liquidados(period), ...p.legajosFuera(period), ...(p.netosBase?.get(period)?.keys() || [])]);
  const pasesOut = faltan.filter(l => sale(l) && !bajaSinLiquidar(l) && !sigueAca(l)
    && (!tieneBaja(p, l, ini, fin) || cobraron.has(l)));

  // Altas del mes que no cobraron: `altasAct` sale de los liquidados, así que solas no aparecían.
  // Se espera que cobre quien ingresó después de lo que cubrió la liquidación del mes anterior y
  // hasta lo que cubrió la de este mes. Lo que cubre una liquidación: hasta su último pago, y nunca
  // más allá del último mes imputado (la que paga en noviembre el sueldo de octubre no alcanza a
  // quien ingresó en noviembre). Quien ingresó después se informa, sin marcarlo.
  const cubiertoHasta = (mes) => {
    const pagos = p.liquidados(mes).filter(l => !egreso(p, l, primerDia(mes), ultimoDia(mes))).flatMap(l => p.entradas(l, mes));
    if (!pagos.length) return null;
    const ultPago = pagos.map(t => t.pago).sort().at(-1);
    const ultImput = ultimoDia(pagos.map(t => (t.imput || t.pago).slice(0, 7)).sort().at(-1));
    return ultImput < ultPago ? ultImput : ultPago;
  };
  const cubiertoAnt = cubiertoHasta(ant), cubiertoAct = cubiertoHasta(period) || fin;
  const desdeSinLiq = cubiertoAnt && cubiertoAnt < ini ? diaMas(cubiertoAnt, 1) : ini;
  const cortes = porImputacion ? empresasCorte : p.empresasSel;
  const empresaAlFin = (leg) => (historia.get(leg) || []).filter(h => h.inicio && h.inicio <= fin).at(-1)?.empresa || null;
  const sinLiquidar = new Map();     // legajo → fecha de alta
  const altasSinEmpresa = new Set();
  // De la tabla y no de `p.fases`: con corte por empresa, `p.fases` ya descartó a quien no tiene empresa cargada.
  for (const r of p.tablas.fases_alta || []) {
    const leg = p.keyFn(r.ID_EMPLEADO), alta = fechaPaquete(r.FEC_ALTA_EMPLEADO);
    if (!leg || !entre(alta, desdeSinLiq, fin) || cobraron.has(leg) || esperado.has(leg)) continue;
    if (cortes.length) {
      const emp = empresaAlFin(leg);
      if (!emp) { altasSinEmpresa.add(leg); continue; }
      if (!cortes.includes(emp)) continue;
    }
    if (!sinLiquidar.has(leg) || alta < sinLiquidar.get(leg)) sinLiquidar.set(leg, alta);
  }
  const altasSinLiq = [...sinLiquidar.keys()].filter(l => sinLiquidar.get(l) <= cubiertoAct).sort();
  const altasPosteriores = [...sinLiquidar.keys()].filter(l => sinLiquidar.get(l) > cubiertoAct).sort();
  if (altasSinEmpresa.size) {
    const n = altasSinEmpresa.size;
    notas.push(`${n} alta${n === 1 ? '' : 's'} sin ningún pago en el mes no tiene${n === 1 ? '' : 'n'} empresa en la historia de empresas (legajo${n === 1 ? '' : 's'} ${[...altasSinEmpresa].sort().join(', ')}): no se puede saber si corresponde${n === 1 ? '' : 'n'} a las empresas de esta corrida. Conviene revisar${n === 1 ? 'la' : 'las'}.`);
  }

  const filas = [];
  for (const l of faltan) {
    const pase = pasesOut.includes(l);
    const sinFinal = bajasSinLiq.includes(l);
    filas.push({ legajo: l, caso: sinFinal ? 'Baja del mes sin liquidación final' : 'Liquidado el mes anterior y no este mes', alerta: true,
      obs: sinFinal ? 'Tiene baja este mes y no se liquidó este mes: falta la liquidación final (o se paga el mes que viene)'
        : pase ? 'Su fila de esta empresa en la historia de empresas se cerró (pase a otra empresa de la base)'
          : tieneBaja(p, l, ini, fin) ? 'Tuvo una baja en el mes, volvió a ingresar y no se liquidó este mes'
            : tieneBaja(p, l, iniAnt, finAnt) ? 'Tuvo una baja el mes anterior, volvió a ingresar y no se liquidó este mes'
            : 'Sin baja el mes anterior ni este y no liquidado este mes',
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
          : `Sin alta desde el cierre del mes anterior (${cierreAnt || 'sin pagos'}): reingreso o vuelta de licencia`,
      sugerencia: pase || finalTardia ? 'explicado' : null });
  }
  for (const l of altasSinLiq) {
    filas.push({ legajo: l, caso: CASO_ALTA_SIN_LIQUIDAR, alta: sinLiquidar.get(l), alerta: true,
      obs: `Tiene alta el ${sinLiquidar.get(l)} y ningún pago en el mes. Puede ser un ingreso que faltó liquidar, o uno que se liquida el mes que viene, se anuló o no cobra por nómina: conviene revisarlo`,
      sugerencia: null });
  }
  for (const l of altasPosteriores) {
    filas.push({ legajo: l, caso: 'Alta posterior a la liquidación del mes', alerta: false,
      obs: `Tiene alta el ${sinLiquidar.get(l)}, después de lo que cubrió la liquidación de este mes: se espera en la del mes que viene`, sugerencia: null });
  }
  // Lo que cambió en la ficha desde el control anterior: se informa, no se marca (D-241). Lo que pidió el cliente se compara con su planilla.
  const cambios = new Map();
  for (const c of cambiosDeFicha(p, { desde: iniAnt, hasta: fin, vistos: cierreAnt && { hasta: finAnt, cierre: cierreAnt } })) {
    if (lAct.has(c.legajo)) cambios.set(c.legajo, [...(cambios.get(c.legajo) || []), c]);
  }
  for (const [l, cs] of [...cambios].sort(([a], [b]) => a.localeCompare(b))) {
    const caso = `Cambió de ${[...new Set(cs.map(c => c.campo.que))].join(' y ')}`;
    const obs = cs.map(c => `${c.antes ? `De «${c.antes}» a «${c.ahora}»` : `Ahora es «${c.ahora}»`}${c.desde ? `, desde el ${fechaCorta(c.desde)}` : ''}.`).join(' ');
    filas.push({ legajo: l, caso, alerta: false, sugerencia: null, obs, dice: `${caso}. ${obs}` });
  }
  const queCambio = [...new Set([...cambios.values()].flat().map(c => c.campo.que))];
  if (cambios.size) notas.push(`Cambios de puesto, categoría o convenio${[...cambios.values()].flat().some(c => c.desde) ? ` que rigen desde el ${fechaCorta(iniAnt)}: si no dice qué tenía antes, el paquete no lo trae` : ' del Tabulado del mes anterior al de este mes'}.`);
  for (const l of bajasAct) filas.push({ legajo: l, caso: 'Baja del mes (liquidación final)', alerta: false, obs: '', sugerencia: null });
  for (const l of altasAct) filas.push({ legajo: l, caso: 'Alta del mes', alerta: false, obs: altasTardias.includes(l) ? 'Ingresó después del cierre del mes anterior' : '', sugerencia: null });

  const esperadoN = lAnt.size - bajasAnt.length + altasAct.length + altasSinLiq.length + pasesIn.length - pasesOut.length;
  const cuadra = esperadoN === lAct.size && faltan.length === pasesOut.length && sobran.length === pasesIn.length && !bajasSinLiq.length && !altasSinLiq.length;
  notas.push(`Alta del mes = ingreso después del cierre de la liquidación del mes anterior (${cierreAnt || 'sin pagos el mes anterior: desde el día 1'}, la última fecha en que cobró más de la mitad de los legajos sin baja ese mes)`
    + (altasTardias.length ? `: ${altasTardias.length} alta${altasTardias.length === 1 ? '' : 's'} de fin del mes anterior.` : '.'));
  const conFila = new Set(filas.map(f => f.legajo));
  const miradas = [...lAct].filter(l => !conFila.has(l)).sort().map(l => ({ legajo: l, dice: 'Sigue' }));
  return {
    controlId: 'm4p_dotacion', period, mesAnterior: ant, filas, miradas, notas, parametrosCliente: [],
    ...(cambios.size ? { cambiaron: `${cambios.size} con cambio de ${queCambio.join(' o ')}` } : {}),
    cuenta: {
      anterior: lAnt.size, bajasAnt: bajasAnt.length, altas: altasAct.length + altasSinLiq.length,
      pasesIn: pasesIn.length, pasesOut: pasesOut.length, esperado: esperadoN,
      actual: lAct.size, bajasMes: bajasAct.length, bajasSinLiquidar: bajasSinLiq.length, altasSinLiquidar: altasSinLiq.length, cuadra,
    },
    // Todo hallazgo cuenta, también los que traen sugerencia "explicado": la
    // sugerencia es una pista y la decide el analista (D3), como en el script.
    legajosAlerta: legajosDeFilas(filas),
    // El que falta en el mes también se miró: "para revisar" nunca pasa a los evaluados.
    conteos: { evaluados: new Set([...lAct, ...legajosDeFilas(filas)]).size, alertas: new Set(filas.filter(f => f.alerta).map(f => f.legajo)).size },
  };
}

// ── 04 Sobregiros ────────────────────────────────────────────────────────────

/**
 * 04 de la v3: lo ajustado por neto negativo (8508) y lo recuperado (8505),
 * sumados CON SIGNO en los últimos 12 meses (Guille, 04/12/2026), tolerancia de
 * un centavo. Si se recuperó de más, se busca hacia atrás el sobregiro que lo
 * cierra, en la historia completa de 8508/8505 (`sobregiros_historia`) o, si el
 * paquete no la trae, en sus 14 meses: queda explicado si se recuperó en 12
 * meses o menos.
 */
function runM4pSobregirosCalculo(_primaryRows, _tabRows, mapping) {
  const e = sinPaquete(mapping); if (e) return e;
  const { paquete: p, period } = mapping;
  const { motivos } = evaluarNecesidades('m4p_sobregiros', mapping.carga, p, period);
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
  const ini12 = meses[meses.length - 1];
  const legs = [...new Set(meses.flatMap(m => p.liquidados(m)))].sort();
  const base = { controlId: 'm4p_sobregiros', period, filas: [], notas: contexto(p), parametrosCliente: [], conteos: { evaluados: 0, alertas: 0 } };
  if (!cgOk && !crOk) {
    const por = (ancla, col) => (!col ? p.faltaAncla(ancla)
      : `${META4_ANCLAS[ancla].ids[0]} es "${p.nombreConcepto(META4_ANCLAS[ancla].ids[0])}", no un ${ancla}`);
    return { ...base, sinMovimientos: true, sinDato: `el cliente no tiene conceptos de sobregiro (${por('sobregiro', cg)}; ${por('recupero', cr)}).` };
  }
  // Historia, de los legajos con pagos en los 12 meses: la completa de 8508/8505
  // (`sobregiros_historia`, sin tope de fecha) si el paquete la trae; si no, lo
  // que trae el acumulado (14 meses), criterio anterior.
  const legSet = new Set(legs);
  const porMes = new Map();          // legajo → mes → [sobregiro, recupero]
  const sumarMes = (leg, pago, vg, vr) => {
    const mes = pago.slice(0, 7);
    if ((!vg && !vr) || mes > period) return;    // lo posterior al mes controlado todavía no pasó
    if (!porMes.has(leg)) porMes.set(leg, new Map());
    const m = porMes.get(leg);
    const v = m.get(mes) || [0, 0];
    m.set(mes, [v[0] + vg, v[1] + vr]);
  };
  const conHistoria = !!p.sobregirosHistoria;
  if (conHistoria) {
    for (const r of p.sobregirosHistoria) {
      if (!legSet.has(r.leg)) continue;
      const s = p.sociedad.get(r.leg);
      if (s && r.sociedad && r.sociedad !== s) continue;     // mismo número en otra sociedad: otra persona
      // Sólo las columnas que son de verdad sobregiro o recupero (las mismas del acumulado).
      const esG = cgOk && r.columna === cg, esR = crOk && r.columna === cr;
      if (esG && esR) continue;                               // una sola columna para los dos: no se pueden separar
      sumarMes(r.leg, r.pago, esG ? r.importe : 0, esR ? r.importe : 0);
    }
  } else {
    for (const t of p.todasLasEntradas()) {
      if (!legSet.has(t.leg)) continue;
      sumarMes(t.leg, t.pago, cgOk ? t.cols.get(cg) || 0 : 0, crOk ? t.cols.get(cr) || 0 : 0);
    }
  }
  const dondeHistoria = conHistoria
    ? `la historia completa de sobregiros (sobregiros_historia${p.sobregirosIlegibles ? `; ${p.sobregirosIlegibles} fila${p.sobregirosIlegibles === 1 ? '' : 's'} con fecha o importe ilegible quedaron afuera` : ''})`
    : 'lo que trae el acumulado del paquete (el paquete no trae sobregiros_historia)';
  const desde = [...porMes.values()].flatMap(m => [...m.keys()]).sort()[0] || null;
  const recientes = [...porMes].filter(([, m]) => [...m.entries()].some(([k, v]) => (v[0] || v[1]) && k >= ini12)).map(([l]) => l).sort();
  const viejos = [...porMes.keys()].filter(l => !recientes.includes(l));
  const notaViejos = viejos.length ? ` ${viejos.length} legajo${viejos.length === 1 ? '' : 's'} con pagos en ${MESES_SOBREGIRO} meses tienen movimiento de sobregiro más viejo, que no se mira.` : '';
  if (!recientes.length) {
    base.notas.push(`Plan de recupero pactado: ${FALTA_PLAN}. Historia mirada: ${dondeHistoria}.${notaViejos}`);
    return { ...base, sinMovimientos: !p.sobregirosIlegibles, sinDato: `sin movimiento de sobregiro ni recupero en ${MESES_SOBREGIRO} meses.` };
  }
  if (!(cgOk && crOk)) {
    return noCorrio(period, ['hay movimiento pero falta uno de los dos conceptos (8508 ajuste por neto negativo / 8505 recupero)']);
  }
  // El recupero se guarda positivo en unas bases y negativo en otras: el signo
  // normal es el de la suma de todos; un reverso es una fila con el signo contrario.
  const signoR = sumar([...porMes.values()].flatMap(m => [...m.values()].map(v => v[1]))) < 0 ? -1 : 1;
  const filas = [], miradas = [];
  let largos = 0;
  for (const l of recientes) {
    const m = porMes.get(l);
    const mirada = (gs, rs, dice) => miradas.push({ legajo: l, sobregiros: gs, recuperos: rs, saldo: centavos(gs - rs), dice,
      cuenta: [...m].sort(([a], [b]) => a.localeCompare(b)).map(([mes, v]) => [mes, centavos(v[0]), centavos(v[1] * signoR)]) });
    const enVentana = [...m.entries()].filter(([k]) => k >= ini12);
    const gs = centavos(sumar(enVentana.map(([, v]) => v[0])));
    const rs = centavos(sumar(enVentana.map(([, v]) => v[1])) * signoR);
    const saldo = centavos(gs - rs);
    if (Math.abs(saldo) <= TOL_IGUAL) { mirada(gs, rs, `Se recuperó todo lo sobregirado en ${MESES_SOBREGIRO} meses`); continue; }
    const fila = { legajo: l, sobregiros: gs, recuperos: rs, saldo, alerta: true, sugerencia: null, obs: '' };
    if (saldo < 0) {
      // Se recuperó más de lo sobregirado en 12 meses: se busca el sobregiro en
      // los meses anteriores, del más nuevo al más viejo, hasta que cierre.
      let acum = saldo, atras = null, deuda = null;
      for (const k of [...m.keys()].filter(k => k < ini12).sort().reverse()) {
        acum += m.get(k)[0] - m.get(k)[1] * signoR;
        if (Math.abs(acum) <= TOL_IGUAL) { atras = k; break; }
        if (acum > 0) { deuda = k; break; }     // el sobregiro viejo es mayor que lo recuperado: el empleado todavía debe
      }
      if (deuda) {
        const desdeDeuda = [...m.entries()].filter(([k]) => k >= deuda).map(([, v]) => v);
        fila.sobregiros = centavos(sumar(desdeDeuda.map(v => v[0])));
        fila.recuperos = centavos(sumar(desdeDeuda.map(v => v[1])) * signoR);
        fila.saldo = centavos(acum);
        fila.obs = `Queda deuda: del sobregiro de ${deuda} (${mesesEntre(deuda, period)} meses atrás) falta recuperar ${fmtNum(fila.saldo)}. Los importes de esta fila cuentan desde ${deuda}`;
        filas.push(fila);
        continue;
      }
      if (atras) {
        // El plazo se mide hasta el recupero que cierra la deuda vieja: el primer
        // mes desde el inicio de la ventana en que lo recuperado alcanza el exceso.
        let ultRec = period, cumR = 0;
        for (const [k, v] of enVentana.sort(([a], [b]) => a.localeCompare(b))) {
          cumR += v[1] * signoR;
          if (cumR >= -saldo - TOL_IGUAL) { ultRec = k; break; }
        }
        const plazo = mesesEntre(atras, ultRec);
        if (plazo <= MESES_SOBREGIRO) {            // lo explica un sobregiro anterior recuperado en plazo
          mirada(gs, rs, `Lo recuperado de más es de un sobregiro de ${atras}, que se terminó de recuperar en ${ultRec}`);
          continue;
        }
        largos++;
        fila.obs = `Se recuperó ${fmtNum(-saldo)} de más; lo cierra un sobregiro de ${atras}, recuperado hasta ${ultRec} (${plazo} meses, más de ${MESES_SOBREGIRO}) y la base no registra un plan de recupero pactado ${FALTA_PLAN}`;
        filas.push(fila);
        continue;
      }
    }
    const sobMes = (m.get(period) || [0, 0])[0];
    if (saldo > 0 && sobMes > 0 && saldo <= sobMes + TOL_IGUAL) {
      fila.sugerencia = 'explicado';
      fila.obs = `Sobregiro del mes (${fmtNum(centavos(sobMes))}) todavía sin recuperar: se recupera en el próximo pago`;
      filas.push(fila);
      continue;
    }
    // Un ajuste por neto negativo guardado en negativo resta como si fuera un recupero, y no siempre lo es: se dice cuáles son.
    const enNegativo = enVentana.filter(([, v]) => centavos(v[0]) < 0).map(([k]) => k).sort();
    fila.obs = saldo > 0
      ? `Saldo a favor de la empresa: sobregiro sin recuperar en ${MESES_SOBREGIRO} meses`
      : `Se recuperó ${fmtNum(-saldo)} de más y no hay sobregiro anterior que lo explique en ${conHistoria ? 'la historia completa' : 'lo que trae el paquete'} (desde ${desde}): saldo a favor del empleado`;
    if (enNegativo.length) fila.obs += `. Ojo: el ajuste por neto negativo de ${enNegativo.join(' y ')} está guardado en negativo y acá resta. Si es un sobregiro cargado con el signo cambiado, el saldo es otro: hay que mirarlo en el recibo`;
    filas.push(fila);
  }
  base.notas.push(`Sobregiros (8508, columna ${cg}) y recuperos (8505, columna ${cr}) sumados con signo en los últimos ${MESES_SOBREGIRO} meses (Guille, 04/12/2026: 12 meses salvo un plan de recupero pactado más largo; plan pactado: ${FALTA_PLAN}). `
    + `Si se recuperó de más, se busca el sobregiro que lo cierra en ${dondeHistoria}, desde ${desde}, y cuenta como explicado sólo si se recuperó en ${MESES_SOBREGIRO} meses o menos (${largos} marcado${largos === 1 ? '' : 's'} por recupero más largo). `
    + `Recuperos guardados con signo ${signoR < 0 ? 'negativo' : 'positivo'} en esta base. Tolerancia de 1 centavo.${notaViejos}`);
  return { ...base, filas, miradas, columnasMiradas: ['Mes de pago', 'Sobregiro', 'Recupero'], desde: ini12, legajosAlerta: legajosDeFilas(filas, () => true),
    conteos: { evaluados: recientes.length, alertas: filas.length } };
}

// ── 16 Vencimientos de contrato y de período de prueba ───────────────────────

/** Tipo de la modalidad de contratación por su nombre (`_c16_tipo_modalidad`). */
function tipoModalidad(nombre) {
  const n = norm(nombre);
  if (n.includes('pasant')) return 'pasantia';
  if (n.includes('prueba')) return 'prueba';
  if (n.includes('plazo fijo') || (n.includes('determinado') && !n.includes('indeterminado'))) return 'plazo_fijo';
  if (n.includes('temporada') || n.includes('eventual')) return 'temporada_eventual';
  if (n.includes('indeterminado') || n.includes('permanente')) return 'indeterminado';
  return 'otra';
}

/**
 * 16 de la v3: avisa sin frenar (nunca rojo, Guille 04/12/2026). Fechas
 * cargadas: sólo lo que vence este mes o el próximo, y no el fin de contrato que
 * coincide con la baja. Por la modalidad vigente: prueba con más de 6 meses
 * desde el alta, plazo fijo sin fecha de fin y prueba sin fecha de fin. Prueba
 * calculada (alta + 6 meses) sólo en indeterminados, en modalidad de prueba y
 * en legajos sin modalidad. Fuera: egresos del mes y pasantías.
 */
function runM4pVencimientosCalculo(_primaryRows, _tabRows, mapping) {
  const e = sinPaquete(mapping); if (e) return e;
  const { paquete: p, period } = mapping;
  const { motivos } = evaluarNecesidades('m4p_vencimientos', mapping.carga, p, period);
  if (motivos.length) return noCorrio(period, motivos);

  const ini = primerDia(period), fin = ultimoDia(period);
  const finSig = ultimoDia(mesMas(period, 1));
  const legs = p.liquidados(period);
  const enMes = new Set(legs);
  const faltan = mapping.carga?.faltantesPorTabla || {};

  // El último contrato de cada legajo liquidado (el de inicio más nuevo).
  const ult = new Map();
  for (const r of p.tablas.hist_contratos || []) {
    const l = p.keyFn(r.ID_EMPLEADO);
    if (!enMes.has(l)) continue;
    const prev = ult.get(l);
    if (!prev || String(r.FEC_INI_CONTRATO ?? '') > String(prev.FEC_INI_CONTRATO ?? '')) ult.set(l, r);
  }
  // Modalidad vigente al cierre del mes: hist_tp_empl + el nombre de mod_contrat.
  const tablasModalidad = !!(p.tablas.hist_tp_empl && p.tablas.mod_contrat) && !faltan.hist_tp_empl?.length && !faltan.mod_contrat?.length;
  const nombreModalidad = new Map();
  for (const r of p.tablas.mod_contrat || []) {
    const id = String(r.ID_MOD_CONTRAT ?? '').trim();
    const nombre = String(r.N_MOD_CONTRAT ?? '').trim()
      || String(Object.entries(r).find(([k, v]) => k.toUpperCase().startsWith('N_') && String(v ?? '').trim())?.[1] ?? '').trim();
    if (id && !nombreModalidad.has(id)) nombreModalidad.set(id, nombre);
  }
  const conNombres = [...nombreModalidad.values()].some(Boolean);
  const modalidad = (l) => {
    if (!tablasModalidad) return { cod: null, nom: '', tipo: null };
    const filas = (p.tpEmpl.get(l) || []).filter(r => fechaPaquete(r.FEC_INICIO) && fechaPaquete(r.FEC_INICIO) <= fin
      && (!fechaPaquete(r.FEC_FIN) || fechaPaquete(r.FEC_FIN) >= fin));
    if (!filas.length) return { cod: null, nom: '', tipo: null };
    const r = filas.reduce((a, b) => (fechaPaquete(b.FEC_INICIO) > fechaPaquete(a.FEC_INICIO) ? b : a));
    const cod = String(r.ID_MOD_CONTRAT ?? '').trim();
    const nom = nombreModalidad.get(cod) || '';
    return { cod, nom, tipo: nom ? tipoModalidad(nom) : null };
  };
  const sinFases = !p.tablas.fases_alta || !!faltan.fases_alta?.length;

  const filas = [], miradas = [];
  let egresos = 0, pasantes = 0, sinModalidad = 0, noIndet = 0, evaluados = 0, conFecha = 0, calculados = 0;
  const aviso = (l, caso, fecha, obs) => filas.push({ legajo: l, caso, fecha, alerta: true, sugerencia: null, obs });
  for (const l of legs) {
    const fases = sinFases ? [] : (p.fases.get(l) || []);
    const bajas = new Set(fases.map(f => f.baja).filter(Boolean));
    if (!sinFases && egreso(p, l, ini, fin)) { egresos++; continue; }   // el vencimiento ya se resolvió con la baja
    const { nom, tipo } = modalidad(l);
    if (tipo === 'pasantia') { pasantes++; continue; }                      // una pasantía no tiene prueba ni plazo
    if (tipo === null) sinModalidad++;
    evaluados++;
    const suyas = filas.length;
    const r = ult.get(l) || {};
    // Una fecha cargada que no se puede leer no se toma como vacía: se marca.
    const ilegible = (campo) => !!String(r[campo] ?? '').trim() && !fechaPaquete(r[campo]);
    for (const [campo, nombre] of [['FEC_FIN_CONTRATO', 'fin de contrato'], ['FEC_FIN_PER_PRUEBA', 'fin del período de prueba']]) {
      if (ilegible(campo)) { conFecha++; aviso(l, 'Fecha ilegible', String(r[campo]).trim(), `La fecha de ${nombre} vino como "${String(r[campo]).trim()}", que no se puede leer`); }
    }
    const fFin = fechaPaquete(r.FEC_FIN_CONTRATO);
    const fPrueba = fechaPaquete(r.FEC_FIN_PER_PRUEBA);
    const altas = fases.map(f => f.alta).filter(a => a && a <= fin).sort();
    const alta = altas.length ? altas[altas.length - 1] : null;
    const modal = nom ? ` (modalidad ${nom})` : '';
    let avisoPrueba = ilegible('FEC_FIN_PER_PRUEBA');   // ya marcada: no se calcula encima
    // 1) Fechas cargadas: sólo lo que vence este mes o el próximo.
    if (fFin) {
      conFecha++;
      if (!bajas.has(fFin) && entre(fFin, ini, finSig)) aviso(l, 'Fin de contrato', fFin, `Fin de contrato el ${fFin}, este mes o el próximo${modal}`);
    }
    if (fPrueba) {
      conFecha++;
      if (entre(fPrueba, ini, finSig)) { avisoPrueba = true; aviso(l, 'Fin del período de prueba', fPrueba, `Fin del período de prueba el ${fPrueba}, este mes o el próximo${modal}`); }
      // Vencido antes de este mes y todavía cargado: se avisa sin frenar, no cuenta para el semáforo
      // (Guille, 04/12/2026, anexo §5 punto 3). Si sigue en modalidad de prueba, ya lo marca el paso 2.
      else if (fPrueba < ini && tipo !== 'prueba') {
        filas.push({ legajo: l, caso: 'Período de prueba vencido y todavía cargado', fecha: fPrueba, alerta: false, aviso: true, sugerencia: null,
          obs: `Fin del período de prueba el ${fPrueba}, antes de este mes: dato para actualizar en Meta4 (aviso, no cuenta para el semáforo)${modal}` });
      }
    }
    // 2) Sigue en modalidad de prueba con el plazo ya cumplido antes de este mes (LCT art. 92 bis).
    if (tipo === 'prueba' && alta && !avisoPrueba && fechaMasMeses(alta, MESES_PRUEBA) < ini) {
      avisoPrueba = true;
      aviso(l, 'Prueba de más de 6 meses', alta, `Sigue con modalidad de período de prueba (${nom}) con más de ${MESES_PRUEBA} meses desde el alta del ${alta}: falta pasarla a la modalidad definitiva`);
    }
    // 3) Plazo fijo sin fecha de fin de contrato.
    if (tipo === 'plazo_fijo' && !fFin && !ilegible('FEC_FIN_CONTRATO')) {
      aviso(l, 'Plazo fijo sin fecha de fin', '', `Modalidad a plazo fijo (${nom}) sin fecha de fin de contrato cargada`);
    }
    // 4) Prueba calculada (sin fecha cargada): sólo indeterminados, modalidad de prueba o sin modalidad.
    if (!fPrueba && alta && !avisoPrueba) {
      if (tipo === 'indeterminado' || tipo === 'prueba' || tipo === null) {
        calculados++;
        const finPrueba = fechaMasMeses(alta, MESES_PRUEBA);
        if (entre(finPrueba, ini, finSig)) {
          avisoPrueba = true;
          aviso(l, 'Fin del período de prueba (calculado)', finPrueba, `Sin fecha de fin de prueba cargada: con ${MESES_PRUEBA} meses desde el alta del ${alta}, el período de prueba termina el ${finPrueba} (este mes o el próximo)${modal}`);
        }
      } else noIndet++;
    }
    // 5) Modalidad de prueba sin fecha de fin (ni de prueba ni de contrato).
    if (tipo === 'prueba' && !fPrueba && !fFin && !avisoPrueba) {
      aviso(l, 'Prueba sin fecha de fin', '', `Modalidad de período de prueba (${nom}) sin fecha de fin cargada; por el alta del ${alta || '—'} termina el ${alta ? fechaMasMeses(alta, MESES_PRUEBA) : '[FALTA: sin alta en fases_alta]'}`);
    }
    if (filas.length > suyas) continue;
    // Qué fecha se miró: la del contrato si tiene fin; si no, la de la prueba (cargada, o calculada donde corresponde).
    const calculada = !fPrueba && alta && (tipo === 'indeterminado' || tipo === 'prueba' || tipo === null) ? fechaMasMeses(alta, MESES_PRUEBA) : null, prueba = fPrueba || calculada;
    // La fecha está en su columna: se repite sólo la de la prueba de quien además tiene fin de contrato.
    const deLaPrueba = prueba ? `Fin de prueba${fFin ? ` el ${prueba}` : ''}${calculada ? ', según el alta' : ''}` : '';
    miradas.push({ legajo: l, fecha: fFin || prueba || '', dice: [fFin && 'Fin de contrato', deLaPrueba].filter(Boolean).join('. ') || 'Sin fecha de fin cargada' });
  }

  const notas = contexto(p);
  notas.push(`Fechas cargadas (fin de contrato y fin de prueba del último contrato): avisa sólo si vencen este mes o el próximo, y no el fin de contrato que coincide con la baja. `
    + `Por la modalidad vigente: prueba con más de ${MESES_PRUEBA} meses desde el alta (LCT art. 92 bis), plazo fijo sin fecha de fin y prueba sin fecha de fin. `
    + `Prueba calculada (alta + ${MESES_PRUEBA} meses) sólo en indeterminados, en modalidad de prueba y sin modalidad. `
    + `Fuera: ${egresos} egreso${egresos === 1 ? '' : 's'} del mes, ${pasantes} pasantía${pasantes === 1 ? '' : 's'}; ${noIndet} con otra modalidad sin cálculo de prueba. `
    + 'Un período de prueba que venció antes de este mes y sigue cargado sale como aviso: no cuenta para el semáforo.');
  if (!tablasModalidad) notas.push('El paquete no trae hist_tp_empl o mod_contrat (o les faltan columnas): no se reconoce la modalidad (pasantías, plazo fijo, prueba) y a todos se les calcula la prueba.');
  else if (!conNombres) notas.push('mod_contrat no trae el nombre de las modalidades: no se reconoce la modalidad (pasantías, plazo fijo, prueba).');
  else if (sinModalidad) notas.push(`${sinModalidad} legajo${sinModalidad === 1 ? '' : 's'} sin modalidad vigente: se les calcula la prueba como antes.`);
  if (sinFases) {
    notas.push(`${p.tablas.fases_alta ? `A fases_alta le faltan las columnas ${faltan.fases_alta.join(', ')}` : 'El paquete no trae fases_alta'}: `
      + 'sólo se controlan las fechas cargadas; no se reconocen los egresos del mes y el fin de prueba sin fecha no se calcula.');
  }
  const base = { controlId: 'm4p_vencimientos', period, filas, miradas, notas, mesesPrueba: MESES_PRUEBA, parametrosCliente: [] };
  if (evaluados === 0) {
    return { ...base, filas: [], miradas: [], conteos: { evaluados: 0, alertas: 0, avisos: 0 },
      sinDato: 'ningún legajo liquidado para evaluar (todos egresos del mes o pasantías).' };
  }
  // Sin un solo contrato en la tabla no hubo fechas para mirar: no sale verde. Y si
  // tampoco están las altas para calcular la prueba, no se controló a nadie.
  const sinContratos = !(p.tablas.hist_contratos || []).length;
  if (sinContratos) Object.assign(base, sinFases && !filas.length ? { sinComparables: true } : { pisoAmarillo: true });
  return { ...base, conFecha, calculados, legajosAlerta: legajosDeFilas(filas),
    conteos: { evaluados, alertas: new Set(filas.filter(f => f.alerta).map(f => f.legajo)).size,
      avisos: new Set(filas.filter(f => f.aviso).map(f => f.legajo)).size } };
}

// ── 17 Netos imposibles ──────────────────────────────────────────────────────

/** 17 de la v3: neto negativo, neto en cero con haberes, o neto mayor que los haberes; tolerancia de 1 peso. */
function runM4pNetosImposiblesCalculo(_primaryRows, _tabRows, mapping) {
  const e = sinPaquete(mapping); if (e) return e;
  const { paquete: p, period } = mapping;
  const { motivos } = evaluarNecesidades('m4p_netos_imposibles', mapping.carga, p, period);
  if (motivos.length) return noCorrio(period, motivos);

  const parametrosCliente = [];
  const colsH = p.colsDeTotales(p.totalesPorNombre(n => n === 'haberes'));
  if (!colsH.length) return noCorrio(period, [MOTIVO_SIN_HABERES]);
  const legs = p.liquidados(period);
  const filas = [];
  const miradas = [];                // los que dieron bien, para poder comprobarlos en la pantalla: no van a la planilla
  const usadas = new Map();          // columna del neto → texto, para la nota
  for (const l of legs) {
    // El neto del legajo: el 9000, o el concepto del parámetro de su empresa.
    const concNeto = p.usarParam('neto_por_concepto', parametrosCliente, l, period);
    const cn = concNeto !== null ? p.colConcepto(concNeto) : p.col('neto');
    const esp = concNeto !== null ? ESP : '';
    usadas.set(cn, concNeto !== null ? `concepto ${concNeto}, columna ${cn}${ESP}` : `columna ${cn} (concepto 9000)`);
    const neto = centavos(p.suma(l, period, [cn]));
    const hab = centavos(p.suma(l, period, colsH));
    if (neto < -TOL_PESO) {
      filas.push({ legajo: l, neto, haberes: hab, alerta: true, sugerencia: 'real', especifico: !!esp, obs: `Neto negativo${esp}` });
    } else if (Math.abs(neto) <= TOL_PESO && hab > TOL_PESO) {
      filas.push({ legajo: l, neto, haberes: hab, alerta: true, sugerencia: null, especifico: !!esp, obs: `Neto en cero teniendo haberes${esp}` });
    } else if (centavos(neto - hab) > TOL_PESO) {
      filas.push({ legajo: l, neto, haberes: hab, alerta: true, sugerencia: null, especifico: !!esp,
        obs: `Neto mayor que los haberes en más de 1 peso (devolución de Ganancias u otro)${esp}` });
    } else {
      miradas.push({ legajo: l, neto, haberes: hab, alerta: false, sugerencia: null, obs: '' });
    }
  }
  const notas = contexto(p);
  const cn = [...usadas.keys()].sort().join(' / ') || p.col('neto');
  notas.push(`Neto: ${[...usadas.values()].sort().join('; ') || `columna ${cn} (concepto 9000)`}; haberes = columna ${colsH.join('+')} (total "Haberes"). Tolerancia de 1 peso.`);
  return { controlId: 'm4p_netos_imposibles', period, filas, miradas, notas, parametrosCliente,
    columnaNeto: cn, columnasHaberes: colsH, legajosAlerta: legajosDeFilas(filas, () => true),
    conteos: { evaluados: legs.length, alertas: filas.length } };
}

// ── 18 Acumuladores negativos ────────────────────────────────────────────────

/**
 * 18 de la v3: por legajo, cada columna de total o de acumulado sumada en todas
 * las imputaciones del mes; marca las que dan negativo. Se suman las
 * imputaciones a propósito: un retroactivo negativo es una corrección. No se
 * marcan: las columnas que el cliente declara negativas por diseño, los totales
 * de licencias, las retenciones cuando Ganancias devuelve lo suficiente, y el
 * presentismo de quien egresó o tuvo ausencias entre el mes anterior y éste.
 */
function runM4pNegativosCalculo(_primaryRows, _tabRows, mapping) {
  const e = sinPaquete(mapping); if (e) return e;
  const { paquete: p, period } = mapping;
  const { motivos } = evaluarNecesidades('m4p_negativos', mapping.carga, p, period);
  if (motivos.length) return noCorrio(period, motivos);

  const cols = p.colsTotalesYAcumulados();
  if (!cols.length) return noCorrio(period, [MOTIVO_SIN_TOTALES]);
  const parametrosCliente = [];
  // Parámetros por la empresa de cada legajo (norma → cliente → empresa).
  const porDisenoDe = (l) => new Set(p.usarParam('columnas_negativas_por_diseno', parametrosCliente, l, period).map(x => String(x).trim().toUpperCase()));
  const nombres = p.nombresPorColumna();
  const nom = (col) => [...(nombres.get(col) || [])];
  const pres = new Set(cols.filter(col => nom(col).some(n => n.includes('presentism'))));
  const lic = new Set(cols.filter(col => !pres.has(col) && nom(col).some(n => n.includes('licencia'))));
  const ret = new Set(cols.filter(col => !pres.has(col) && !lic.has(col) && nom(col).some(n => /^total (retenc|retenid|descuento)/.test(n))));
  const colsAus = [...nombres].filter(([col, ns]) => p.colsRl.has(col) && [...ns].some(n => /no trabaj|ausenc|inasist/.test(n))).map(([c]) => c).sort();
  const colIg = p.col('ganancias');
  const ant = mesMas(period, -1);
  const iniAus = primerDia(ant), finAus = ultimoDia(period);
  const hayAus = !!p.tablas.ausentismos;
  const aus = new Set();
  for (const r of p.tablas.ausentismos || []) {
    const i = fechaPaquete(r.FEC_INICIO), f = fechaPaquete(r.FEC_FIN);
    if (i && i <= finAus && (!f || f >= iniAus)) aus.add(p.keyFn(r.ID_EMPLEADO));
  }
  const legs = p.liquidados(period);
  const omit = {};
  const omitir = (k) => { omit[k] = (omit[k] || 0) + 1; };
  const filas = [], miradas = [];
  for (const l of legs) {
    const suyas = filas.length, cuenta = [];
    const porDiseno = porDisenoDe(l);
    const ausLiq = p.usarParam('ausencias_en_liquidacion', parametrosCliente, l, period);
    for (const col of cols) {
      const v = centavos(p.suma(l, period, [col]));
      if (v) cuenta.push([p.conceptosDeColumna(col).map(c => c.NOMBRE_LARGO).filter(Boolean).join(' / ') || col, v]);
      if (v >= -TOL_IGUAL) continue;
      if (porDiseno.has(col)) { omitir('declaradas por el cliente'); continue; }
      if (lic.has(col)) { omitir('totales de licencias'); continue; }
      if (ret.has(col) && colIg) {
        const ig = centavos(p.suma(l, period, [colIg]));
        if (ig < 0 && v >= ig - TOL_PESO) { omitir('retenciones por devolución de Ganancias'); continue; }
      }
      const concepto = p.conceptosDeColumna(col).map(c => c.NOMBRE_LARGO).filter(Boolean).join(' / ');
      if (pres.has(col)) {
        const baja = egreso(p, l, primerDia(period), ultimoDia(period));
        const liqAus = ausLiq && colsAus.some(x => p.suma(l, period, [x]) || p.suma(l, ant, [x]));
        if (baja || aus.has(l) || liqAus) { omitir('presentismo con ausencias o egreso'); continue; }
        const lugares = [...(hayAus ? ['la tabla de ausentismos'] : []), ...(ausLiq ? [`la liquidación${ESP}`] : [])].join(' ni en ');
        filas.push({ legajo: l, columna: col, concepto, valor: v, alerta: true, sugerencia: null, especifico: ausLiq,
          obs: `Presentismo negativo en el mes, sin egreso${lugares ? ` ni ausencias entre el mes anterior y este en ${lugares}` : ' (el paquete no trae ausentismos: sólo se miró el egreso)'}` });
        continue;
      }
      filas.push({ legajo: l, columna: col, concepto, valor: v, alerta: true, sugerencia: null,
        obs: 'Negativo en el mes con todas las imputaciones sumadas' });
    }
    if (filas.length > suyas) continue;
    const esperados = cuenta.filter(([, v]) => v < -TOL_IGUAL).length;
    miradas.push({ legajo: l, cuenta, dice: !cuenta.length ? 'Todos sus totales y acumulados están en cero'
      : `${cuenta.length === 1 ? 'Un total o acumulado' : `${cuenta.length} totales y acumulados`} con importe, ${esperados ? `${esperados} en negativo por algo esperado` : 'ninguno negativo'}` });
  }
  const notas = contexto(p);
  const ausPc = parametrosCliente.filter(x => x.nombre === 'ausencias_en_liquidacion' && x.valor);
  const disPc = parametrosCliente.filter(x => x.nombre === 'columnas_negativas_por_diseno');
  notas.push(`Sólo totales y conceptos que se llaman "acumulado"; por legajo se suman todas las imputaciones del mes. No se marcan: totales de licencias (${[...lic].sort().join(', ') || 'ninguno'}); `
    + `retenciones (${[...ret].sort().join(', ') || 'ninguna'}) cuando Ganancias devuelve en el mes lo suficiente para explicarlas; `
    + `presentismo (${[...pres].sort().join(', ') || 'ninguno'}) si el legajo egresa en el mes o tiene ausencias entre el mes anterior y este`
    + (hayAus ? ' (tabla de ausentismos' : ' (el paquete no trae ausentismos: sólo el egreso')
    + (ausPc.length ? `, y conceptos de ausencia de la liquidación${ESP}, ${ausPc.map(textoAplica).join('; ')}: ${colsAus.join(', ') || 'ninguno'})` : '; los conceptos de ausencia de la liquidación no cuentan: parámetro ausencias_en_liquidacion en "no")')
    + `. Omitidos: ${Object.entries(omit).sort().map(([k, n]) => `${n} ${k}`).join(', ') || 'ninguno'}.`);
  for (const pc of disPc) notas.push(`Columnas negativas por diseño${ESP}, ${textoAplica(pc)}: ${[...pc.valor].map(x => String(x).trim().toUpperCase()).sort().join(', ')}.`);
  return { controlId: 'm4p_negativos', period, filas, miradas, columnasMiradas: ['Total o acumulado', 'Importe del mes'], notas, columnas: cols.length, parametrosCliente,
    legajosAlerta: legajosDeFilas(filas, () => true),
    conteos: { evaluados: legs.length, alertas: new Set(filas.map(f => f.legajo)).size } };
}

// ── Lo que el control no miró ("listo con menos") ──────────────────────────

/**
 * Cada control corre igual que antes y, si le faltó algo opcional, el resultado
 * lleva `sinMirar`: la misma lista que la pantalla mostró antes de correr, para
 * que la tarjeta del resultado la repita. Las notas de cada control siguen
 * diciendo el detalle técnico.
 */
function conLoQueNoMiro(controlId, calcular) {
  return (primaryRows, tabRows, mapping) => {
    const res = calcular(primaryRows, tabRows, mapping);
    if (!res || res.error || !mapping?.carga) return res;
    const { sinMirar } = evaluarNecesidades(controlId, mapping.carga, mapping.paquete, mapping.period, mapping.archivos);
    const variasSociedades = legajosDudosos(mapping.paquete, mapping.period, NECESIDADES[controlId].meses);
    return { ...res, ...(sinMirar.length ? { sinMirar } : {}), ...(variasSociedades.length ? { variasSociedades } : {}) };
  };
}

export const runM4pNetos = conLoQueNoMiro('m4p_netos', runM4pNetosCalculo);
export const runM4pAportes = conLoQueNoMiro('m4p_aportes', runM4pAportesCalculo);
export const runM4pVacaciones = conLoQueNoMiro('m4p_vacaciones', runM4pVacacionesCalculo);
export const runM4pBancarios = conLoQueNoMiro('m4p_bancarios', runM4pBancariosCalculo);
export const runM4pDotacion = conLoQueNoMiro('m4p_dotacion', runM4pDotacionCalculo);
export const runM4pSobregiros = conLoQueNoMiro('m4p_sobregiros', runM4pSobregirosCalculo);
export const runM4pVencimientos = conLoQueNoMiro('m4p_vencimientos', runM4pVencimientosCalculo);
export const runM4pNetosImposibles = conLoQueNoMiro('m4p_netos_imposibles', runM4pNetosImposiblesCalculo);
export const runM4pNegativos = conLoQueNoMiro('m4p_negativos', runM4pNegativosCalculo);

/**
 * Los controles que viven en otro archivo (09, 11 y 22, en
 * meta4PaqueteEntregables.js): acá se les pone lo común a todos (que haya
 * paquete, que tenga lo que el control necesita, las notas de contexto) y el
 * otro archivo hace sólo la cuenta.
 */
function deOtroArchivo(controlId, calcular) {
  return conLoQueNoMiro(controlId, (_primaryRows, _tabRows, mapping) => {
    const e = sinPaquete(mapping); if (e) return e;
    const { paquete: p, period } = mapping;
    const { motivos } = evaluarNecesidades(controlId, mapping.carga, p, period, mapping.archivos);
    if (motivos.length) return noCorrio(period, motivos);
    return calcular(p, period, contexto(p), mapping);
  });
}
/** Los que con Axton salen de otros reportes y por eso tienen su propia cuenta (D-225). */
const segunSistema = (conMeta4, conAxton) => (p, period, notas, mapping) => (mapping.carga?.sistema === 'axton' ? conAxton : conMeta4)(p, period, notas);
export const runM4pNovedades = deOtroArchivo('m4p_novedades', segunSistema(calcularNovedades, calcularNovedadesAxton));
export const runM4pForzados = deOtroArchivo('m4p_forzados', segunSistema(calcularForzados, calcularFijosAxton));
export const runM4pDesglosada = deOtroArchivo('m4p_desglosada', segunSistema(calcularDesglosada, calcularAsientoAxton));
// 08, 12 y los que leen archivos del período (10, 12 de la planilla y 20): el cuarto argumento es el `mapping`.
export const runM4pContribuciones = deOtroArchivo('m4p_contribuciones',
  (p, period, notas, mapping) => calcularContribuciones(p, period, notas, { axton: mapping.carga?.sistema === 'axton' }));
export const runM4pAusentismo = deOtroArchivo('m4p_ausentismo', (p, period, notas) => calcularAusentismo(p, period, notas));
/** El contexto de los controles de planilla: el cliente (cada uno tiene su formato) y las notas. */
const contextoPlanilla = (notas, mapping) => ({ clientCode: mapping.clientCode ?? null, notas });
export const runM4pPlanillaNovedades = deOtroArchivo('m4p_planilla_novedades',
  (p, period, notas, mapping) => calcularPlanilla10(p, period, contextoPlanilla(notas, mapping), mapping.archivos?.planilla || []));
export const runM4pPlanillaAusencias = deOtroArchivo('m4p_planilla_ausencias',
  (p, period, notas, mapping) => calcularPlanilla12(p, period, contextoPlanilla(notas, mapping), mapping.archivos?.planilla || []));
export const runM4pAcreditacion = deOtroArchivo('m4p_acreditacion',
  (p, period, notas, mapping) => calcularAcreditacion(p, period, notas, mapping.archivos?.acreditacion || [], { axton: mapping.carga?.sistema === 'axton' }));
// 23, 24 y 25 (D-180).
export const runM4pSac = deOtroArchivo('m4p_sac', calcularSac);
export const runM4pConceptoFalta = deOtroArchivo('m4p_concepto_falta', calcularConceptoFalta);
export const runM4pAumentoSinRetro = deOtroArchivo('m4p_aumento_sin_retro', calcularAumentoSinRetro);
// 26: el mismo control con los reportes de Axton (D-186) y con el paquete de Meta4 (D-187).
export const runM4pGanancias = deOtroArchivo('m4p_ganancias', calcularGananciasDelPaquete);
// 27 y 28: el mismo cálculo para los dos sistemas; cada uno arma las filas que leen (D-188 y D-189).
export const runM4pGananciasImpuesto = deOtroArchivo('m4p_ganancias_impuesto', conFilasDeGanancias(calcularImpuesto));
export const runM4pGananciasVariaciones = deOtroArchivo('m4p_ganancias_variaciones', conFilasDeGanancias(calcularVariaciones));

// ── summarize: uno para todos ───────────────────────────────────────────

const TITULOS = {
  m4p_netos: 'Variación de netos',
  m4p_aportes: 'Aportes con tope',
  m4p_vacaciones: 'Vacaciones pagas contra descontadas',
  m4p_bancarios: 'Datos bancarios',
  m4p_dotacion: 'Dotación',
  m4p_sobregiros: 'Sobregiros',
  m4p_vencimientos: 'Vencimientos de contrato y de período de prueba',
  m4p_netos_imposibles: 'Netos imposibles',
  m4p_negativos: 'Acumuladores negativos',
  ...TITULOS_ENTREGABLES,
  ...TITULOS_CONTRIBUCIONES,
  ...TITULOS_AUSENTISMO,
  ...TITULOS_PLANILLAS,
  ...TITULOS_ACREDITACION,
  ...TITULOS_HABERES,
  ...TITULOS_GANANCIAS,
  ...TITULOS_IMPUESTO,
  ...TITULOS_VARIACIONES,
};

/** "Específico del cliente": un renglón por parámetro que el control usó con un valor distinto del de la norma. */
function insightsParametros(results) {
  return (results.parametrosCliente || []).map(pc => ({
    type: 'info',
    label: `Específico del cliente: ${pc.nombre} = ${textoValor(pc.valor)} (aplica a ${textoAplica(pc)})${pc.motivo ? `. Motivo: ${pc.motivo}` : ' (sin motivo cargado)'}.`,
  }));
}

/** "Corrió con menos": lo que el control no miró porque al paquete le faltó algo opcional. */
function textoSinMirar(results) {
  const xs = results.sinMirar || [];
  const porQue = results.sistema === 'axton' ? 'no sale en los reportes de Axton que se subieron' : 'al paquete le faltó una tabla o columna que no es imprescindible';
  return xs.length ? `Corrió con menos: ${xs.join('; ')} (${porQue}).` : null;
}
function insightsSinMirar(results) {
  const t = textoSinMirar(results);
  return t ? [{ type: 'warning', label: t }] : [];
}
/** Las filas de «Por dónde empezar»: primero las que hay que revisar; los avisos, si queda lugar. */
export const filasParaEmpezar = (filas, max = 12) => filas.filter(f => f.alerta || f.aviso).sort((a, b) => !a.alerta - !b.alerta).slice(0, max);

/**
 * Hallazgos que no son de un legajo (un concepto con un valor que no se usa,
 * una paga que no balancea): no entran en la cuenta de legajos, así que se
 * dicen aparte y el control no sale verde.
 */
function textoFueraDeLegajo(results) {
  const xs = results.fueraDeLegajo || [];
  return xs.length ? `Además, fuera de la cuenta de legajos: ${xs.join('; ')}.` : null;
}
function insightsFueraDeLegajo(results) {
  const t = textoFueraDeLegajo(results);
  return t ? [{ type: 'warning', label: t, general: true }] : [];
}

/** 01: quien tuvo una baja en el mes y volvió a entrar puede traer una liquidación final adentro del neto, aunque no se marque. */
function textoReingresos(results) {
  const xs = results.reingresos || [];
  if (!xs.length) return null;
  const n = xs.length;
  return `${n} legajo${n === 1 ? '' : 's'} con baja y reingreso en el mes: ${xs.slice(0, MAX_LEGAJOS_AVISO).join(', ')}${n > MAX_LEGAJOS_AVISO ? ` y ${n - MAX_LEGAJOS_AVISO} más` : ''}. `
    + 'El neto puede traer una liquidación final. No cambia el color: se marca sólo si pasa el umbral.';
}

/** Avisan sin frenar, su semáforo nunca pasa de amarillo: 16 (criterio de Guille del 04/12/2026) y 28 (del 25/12/2026, D-209). */
const TECHO_AVISO = new Set(['m4p_vencimientos', 'm4p_ganancias_variaciones']);

function summarizeM4p(results) {
  if (results.error) {
    return {
      status: 'error', sinControlar: true, headline: results.error, insights: insightsParametros(results),
      unit: null, unitsTotal: null, unitsWithDiff: null,
      diffTotalAmount: null, worstCase: null, contextNote: null,
      resumen: resumenStats({ unit: null, rows: [], notApplicable: ['signed', 'buckets', 'group', 'cause', 'top', 'keys'] }),
    };
  }
  const { evaluados, alertas } = results.conteos;
  const titulo = TITULOS[results.controlId];
  if (results.sinDato) {
    return {
      status: 'info', headline: `${titulo}: ${results.sinDato}`, insights: [...insightsSinMirar(results), ...insightsParametros(results)],
      unit: 'legajo', unitsTotal: 0, unitsWithDiff: 0, ...sinMovimientosDe(results),
      diffTotalAmount: null, worstCase: null, contextNote: null,
      resumen: resumenStats({ unit: null, rows: [], notApplicable: ['signed', 'buckets', 'group', 'cause', 'top', 'keys'] }),
    };
  }
  // Corrió pero no pudo comparar a ningún legajo: no controló nada, y eso no es rojo ni verde (D-118).
  // Si además hay un hallazgo que frena solo (pisoRojo) o legajos marcados, manda lo que encontró.
  const sinControlar = !!results.sinComparables && !results.pisoRojo && !alertas;
  const headline = sinControlar
    ? 'Sin controlar: no se pudo comparar a ningún legajo.'
    : evaluados === 0
      ? `${titulo}: nadie para evaluar en el período.`
      : `${titulo}: ${alertas} de ${evaluados} legajo${evaluados === 1 ? '' : 's'} para revisar.`;
  const fuera = textoFueraDeLegajo(results);
  const sociedades = textoVariasSociedades(results);
  const reingresos = textoReingresos(results);
  return {
    status: alertas || fuera || sociedades || results.pisoAmarillo ? 'warning' : 'success',
    ...(sinControlar ? { sinControlar: true } : {}),
    headline: [headline, fuera, ...(results.notasAceptadas || [])].filter(Boolean).join(' '),
    insights: [
      ...(results.notasAceptadas || []).map(label => ({ type: 'success', label })),
      ...insightsFueraDeLegajo(results),
      ...(sociedades ? [{ type: 'warning', label: sociedades }] : []),
      ...(reingresos ? [{ type: 'warning', label: reingresos }] : []),
      ...insightsSinMirar(results),
      ...insightsParametros(results),
      ...(results.conteos.avisos ? [{ type: 'info', label: `${results.conteos.avisos} legajo${results.conteos.avisos === 1 ? '' : 's'} con aviso, que no cuenta para el semáforo.` }] : []),
      ...(results.notas || []).map(n => ({ type: 'info', label: n })),
    ],
    ...(TECHO_AVISO.has(results.controlId) ? { semaforoCeiling: 'warn' } : {}),
    unit: 'legajo',
    unitsTotal: evaluados,
    unitsWithDiff: alertas,
    // Un control que no evaluó a nadie, o que dejó legajos sin controlar, no sale verde (D-107).
    // La paga de la desglosada que no balancea pinta rojo por sí sola (22, criterio de Guille del 05/12/2026).
    // Ningún legajo se pudo comparar (criterio de Guille, 05/12/2026): no sale verde con cero diferencias.
    // Desde el 09/12/2026 sale "sin controlar" (arriba, `sinControlar`) y no rojo: el rojo es "hay diferencias".
    ...(results.pisoRojo || (results.sinComparables && alertas) ? { semaforoFloor: 'error' }
      : evaluados === 0 || results.sinControlar > 0 || fuera || sociedades || results.pisoAmarillo ? { semaforoFloor: 'warn' } : {}),
    diffTotalAmount: null,
    worstCase: null,
    contextNote: '',   // sin nota repetida en cada tarjeta
    resumen: resumenStats({
      unit: null,
      ...resumenPorLegajo(results.legajosAlerta, alertas),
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
export const summarizeM4pAportes = summarizeM4p;
export const summarizeM4pVacaciones = summarizeM4p;
export const summarizeM4pBancarios = summarizeM4p;
export const summarizeM4pDotacion = summarizeM4p;
export const summarizeM4pSobregiros = summarizeM4p;
export const summarizeM4pVencimientos = summarizeM4p;
export const summarizeM4pNetosImposibles = summarizeM4p;
export const summarizeM4pNegativos = summarizeM4p;
export const summarizeM4pNovedades = summarizeM4p;
export const summarizeM4pForzados = summarizeM4p;
export const summarizeM4pDesglosada = summarizeM4p;
export const summarizeM4pContribuciones = summarizeM4p;
export const summarizeM4pAusentismo = summarizeM4p;
export const summarizeM4pPlanillaNovedades = summarizeM4p;
export const summarizeM4pPlanillaAusencias = summarizeM4p;
export const summarizeM4pAcreditacion = summarizeM4p;
export const summarizeM4pSac = summarizeM4p;
export const summarizeM4pConceptoFalta = summarizeM4p;
export const summarizeM4pAumentoSinRetro = summarizeM4p;
export const summarizeM4pGanancias = summarizeM4p;
export const summarizeM4pGananciasImpuesto = summarizeM4p;
export const summarizeM4pGananciasVariaciones = summarizeM4p;

// ── Pantalla de resultados ───────────────────────────────────────────────────

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
const pct = (v) => `${v >= 0 ? '+' : ''}${v.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} %`;
const cant = (v) => v.toLocaleString('es-AR', { maximumFractionDigits: 2 });
const SUGERENCIA = { explicado: 'Probablemente explicado', real: 'Probablemente real' };
const cbuCorto = (cbu) => (cbu ? `…${String(cbu).slice(-4)}` : '—');

/** Toda variación dice contra qué mes se compara: «Variación contra Noviembre 2026». */
export const contraMesAnterior = (que, results) => `${que} contra ${periodToLabel(results.mesAnterior) || 'el mes anterior'}`;

/** Columnas de la planilla y del CSV por control. También las usa el Excel de la corrida automática (D-152). */
export function columnasDe(results) {
  const id = results.controlId;
  const legajo = { key: 'legajo', label: 'Legajo', band: 'Legajo', cell: f => esc(f.legajo || f.quien), csv: f => f.legajo || f.quien || '' };
  const obs = { key: 'obs', label: 'Observación', band: 'Revisión', cell: f => esc(f.obs || '—'), csv: f => f.obs || '' };
  const sug = { key: 'sugerencia', label: 'Sugerencia del control', band: 'Revisión', close: true,
    cell: f => esc(SUGERENCIA[f.sugerencia] || '—'), csv: f => SUGERENCIA[f.sugerencia] || '' };
  for (const tabla of [...(results.sistema === 'axton' ? [COLUMNAS_CARGADO] : []), COLUMNAS_ENTREGABLES, COLUMNAS_CONTRIBUCIONES, COLUMNAS_AUSENTISMO, COLUMNAS_PLANILLAS, COLUMNAS_ACREDITACION, COLUMNAS_HABERES, COLUMNAS_GANANCIAS, COLUMNAS_IMPUESTO, COLUMNAS_VARIACIONES]) {
    if (tabla[id]) return tabla[id]({ legajo, obs, sug });
  }
  if (id === 'm4p_netos') {
    const variacion = contraMesAnterior('Variación', results);
    const pctOSin = (v) => (v === null || v === undefined ? 'sin base' : pct(v));
    const cols = [legajo,
      { key: 'netoAnt', label: 'Neto mes anterior', band: 'Neto', num: true, csv: f => fmtNum(f.netoAnt) },
      { key: 'netoAct', label: 'Neto del mes', sub: 'con retroactivos', band: 'Neto', num: true, csv: f => fmtNum(f.netoAct) },
      { key: 'retro', label: 'Retroactivo', sub: 'incluido en el neto del mes', band: 'Neto', num: true, csv: f => fmtNum(f.retro) },
      { key: 'varPct', label: variacion, band: 'Neto', close: true, num: true, total: false, cell: f => esc(f.baja ? 'egreso' : pctOSin(f.varPct)), csv: f => (f.baja ? 'egreso' : pctOSin(f.varPct)) },
      { key: 'habAnt', label: 'Habitual mes anterior', band: 'Sin retro, anticipos ni no habituales', num: true, csv: f => fmtNum(f.habAnt) },
      { key: 'habAct', label: 'Habitual del mes', band: 'Sin retro, anticipos ni no habituales', num: true, csv: f => fmtNum(f.habAct) },
      { key: 'varHabPct', label: variacion, band: 'Sin retro, anticipos ni no habituales', close: true, num: true, total: false, cell: f => esc(f.baja ? '—' : pctOSin(f.varHabPct)), csv: f => (f.baja ? '' : pctOSin(f.varHabPct)) },
      { key: 'cualesAct', label: 'Sacado del mes', band: 'Qué se sacó', cell: f => esc(f.cualesAct || '—'), csv: f => f.cualesAct },
      { key: 'cualesAnt', label: 'Sacado del mes anterior', band: 'Qué se sacó', close: true, cell: f => esc(f.cualesAnt || '—'), csv: f => f.cualesAnt },
    ];
    const bandaHh = results.haberesMarcan ? 'Haberes habituales' : 'Haberes habituales (contexto)';
    cols.push({ key: 'hhAnt', label: 'Mes anterior', band: bandaHh, num: true, csv: f => fmtNum(f.hhAnt) });
    cols.push({ key: 'hhAct', label: 'Del mes', band: bandaHh, num: true, csv: f => fmtNum(f.hhAct) });
    cols.push({ key: 'varHhPct', label: variacion, band: bandaHh, close: true, cell: f => esc(f.baja ? '—' : pctOSin(f.varHhPct)), csv: f => (f.baja ? '' : pctOSin(f.varHhPct)) });
    if (results.conGanancias) {
      cols.push({ key: 'igAnt', label: 'Ganancias mes anterior', band: 'Ganancias', num: true, csv: f => fmtNum(f.igAnt) });
      cols.push({ key: 'igAct', label: 'Ganancias del mes', band: 'Ganancias', num: true, close: true, csv: f => fmtNum(f.igAct) });
    }
    return [...cols, obs, sug];
  }
  if (id === 'm4p_vacaciones') {
    return [legajo,
      { key: 'pag', label: 'Días pagos', sub: 'mes anterior + este, donde se descuenta', band: 'Días', cell: f => esc(cant(f.pag)), csv: f => cant(f.pag) },
      { key: 'des', label: 'Días descontados', sub: 'mes anterior + este', band: 'Días', cell: f => esc(cant(f.des)), csv: f => cant(f.des) },
      { key: 'saldo', label: 'Pagos − descontados', band: 'Días', close: true, cell: f => esc(cant(f.saldo)), csv: f => cant(f.saldo) },
      { key: 'fuera', label: 'Pagos en otros tipos de pago', sub: 'no se comparan', band: 'Fuera de la comparación', close: true, cell: f => esc(cant(f.fuera)), csv: f => cant(f.fuera) },
      obs, sug];
  }
  if (id === 'm4p_aportes') {
    const ap = (k, nombre, close) => [
      { key: `real_${k}`, label: 'Retenido', band: nombre, num: true, csv: f => fmtNum(f.real[k]) },
      { key: `esp_${k}`, label: 'Esperado', band: nombre, num: true, csv: f => fmtNum(f.esp[k]) },
      { key: `dif_${k}`, label: 'Diferencia', band: nombre, num: true, close, csv: f => fmtNum(f.dif[k]) },
    ];
    return [legajo,
      { key: 'rem', label: 'Remuneración', sub: 'pagada en el mes', band: 'Base', num: true, csv: f => fmtNum(f.rem) },
      { key: 'topeEf', label: 'Tope aplicado', band: 'Base', num: true, total: false, csv: f => fmtNum(f.topeEf) },
      { key: 'baseSac', label: 'Base SAC', band: 'Base', num: true, csv: f => fmtNum(f.baseSac) },
      { key: 'osExtra', label: 'No rem. con obra social', band: 'Base', num: true, close: true, csv: f => fmtNum(f.osExtra) },
      ...ap('jub', 'Jubilación', true), ...ap('ley', 'Ley 19032', true), ...ap('os', 'Obra social', true),
      obs, sug];
  }
  if (id === 'm4p_bancarios') {
    return [legajo,
      { key: 'forma', label: 'Forma de pago', band: 'Dato de pago', cell: f => esc(f.forma ? `${f.forma} ${f.nombreForma}`.trim() : '—'), csv: f => `${f.forma} ${f.nombreForma}`.trim() },
      { key: 'banco', label: 'Banco', band: 'Dato de pago', cell: f => esc(f.banco || '—'), csv: f => f.banco || '' },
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
      { key: 'valor', label: 'Valor del mes', sub: 'todas las imputaciones', band: 'Acumulador', num: true, close: true, total: false, csv: f => fmtNum(f.valor) },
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
    tone: alertas || results.fueraDeLegajo?.length || results.variasSociedades?.length ? 'warn' : 'ok',
    title: `${titulo}: ${alertas} para revisar de ${evaluados} legajo${evaluados === 1 ? '' : 's'}`,
    body: alertas ? 'La sugerencia del control (probablemente explicado o probablemente real) es una pista: decide el analista.' : '',
  });

  const tiles = [{ label: 'Legajos evaluados', value: evaluados }, { label: 'Para revisar', value: alertas, tone: alertas ? 'warn' : undefined }];
  if (results.controlId === 'm4p_netos') {
    tiles.push({ label: 'Umbral', value: `${results.umbralPct} %`, sub: `${results.mesAnterior} contra ${results.period}` });
    tiles.push({ label: 'Columna del neto', value: esc(results.columnaNeto), sub: esc(results.deDonde || 'concepto 9000') });
  }
  if (results.controlId === 'm4p_dotacion') {
    const c = results.cuenta;
    tiles.push({ label: 'Mes anterior', value: c.anterior });
    tiles.push({ label: 'Este mes', value: c.actual, sub: c.cuadra ? 'cuadra' : `esperado ${c.esperado}`, tone: c.cuadra ? undefined : 'warn' });
  }
  if (results.controlId === 'm4p_vencimientos') {
    tiles.push({ label: 'Semáforo', value: 'aviso', sub: 'este control avisa sin frenar: nunca sale en rojo' });
    if (results.conteos.avisos) tiles.push({ label: 'Avisos', value: results.conteos.avisos, sub: 'prueba vencida y cargada; no cuentan para el semáforo' });
  }
  if (results.controlId === 'm4p_aportes') {
    const regs = new Set(results.filas.filter(f => f.regimen).map(f => f.legajo)).size;
    tiles.push({ label: 'Régimen especial', value: regs, sub: 'pasantías y jubilados, con su norma' });
  }
  if (results.controlId === 'm4p_netos_imposibles') {
    tiles.push({ label: 'Columna del neto', value: esc(results.columnaNeto), sub: `haberes: ${esc(results.columnasHaberes.join(' + '))}` });
  }
  if (results.controlId === 'm4p_sobregiros') {
    tiles.push({ label: 'Ventana', value: esc(`${results.desde} a ${results.period}`), sub: `${MESES_SOBREGIRO} meses` });
  }
  if (results.controlId === 'm4p_vacaciones') {
    tiles.push({ label: 'Con vacaciones pagas', value: results.conPago, sub: `de ${results.liquidados} liquidados${results.noComparables ? `; ${results.noComparables} no comparables` : ''}` });
  }
  // Fichas propias del control (los que viven en otro archivo las traen en el resultado).
  for (const t of results.fichas || []) tiles.push({ ...t, value: esc(t.value), sub: t.sub ? esc(t.sub) : undefined });
  renderTiles(panel, tiles);

  const frase = (f) => { const recibo = leerRecibo(f, results); return recibo && fraseDeRecibo(f, recibo); };
  const items = filasParaEmpezar(results.filas).map(f => ({
    sev: f.sugerencia === 'explicado' || f.aviso ? 'lo' : 'hi',
    who: f.quien || `Legajo ${f.legajo}`,
    what: frase(f) || f.obs || (results.controlId === 'm4p_netos' && f.varPct !== null ? `Variación ${pct(f.varPct)}` : 'Para revisar'),
    why: f.aviso ? (results.fueraDeLegajo?.length ? 'Aviso: no cuenta como legajo para revisar' : 'Aviso: no cuenta para el semáforo') : `${SUGERENCIA[f.sugerencia] || 'Sin sugerencia del control'}${f.especifico ? ' · específico del cliente' : ''}`,
  }));
  if (items.length) renderIssues(panel, { heading: 'Por dónde empezar', items });

  // Los avisos y las notas no van acá: ya están en la tarjeta del control, y cada dato va una vez por pantalla (D-219).
  if (results.controlId === 'm4p_dotacion') {
    const c = results.cuenta;
    renderChecks(panel, { heading: 'La cuenta de la dotación', items: [{
      ok: c.cuadra,
      label: 'Mes anterior − bajas del mes anterior + altas del mes ± pases = liquidados este mes',
      detail: `${c.anterior} − ${c.bajasAnt} + ${c.altas} + ${c.pasesIn} − ${c.pasesOut} = ${c.esperado}; liquidados ${c.actual}`
        + (c.bajasSinLiquidar ? `; ${c.bajasSinLiquidar} baja${c.bajasSinLiquidar === 1 ? '' : 's'} del mes sin liquidación final` : '')
        + (c.altasSinLiquidar ? `; ${c.altasSinLiquidar} alta${c.altasSinLiquidar === 1 ? '' : 's'} sin liquidar este mes` : ''),
    }] });
  }
}

/** Bajar o copiar la tabla completa, con todas las columnas. */
function menuDeExportar(exportEl, results, columns) {
  const headers = encabezadosCsv(columns);
  const rowsCsv = () => results.filas.map(f => columns.map(c => c.csv(f)));
  renderExportMenu(exportEl, {
    items: [
      { key: 'csv', label: '📄 Exportar CSV', desc: 'La tabla completa, sin formato.',
        action: () => downloadCsv(headers, rowsCsv(), `${results.controlId}_${results.period}.csv`) },
      { key: 'copy', label: '📋 Copiar la tabla', desc: 'Se pega directo en Excel.',
        action: () => copyRowsToClipboard(headers, rowsCsv()) },
    ],
    note: 'Lleva legajos e importes: es de uso interno del estudio.',
  });
}

/**
 * El Detalle de la Variación de netos: un legajo abajo del otro, y al abrirlo su liquidación de los dos meses (D-220).
 * Reemplaza a la planilla de 17 columnas, que obligaba a correrse al costado y no decía qué concepto movió el neto; esas
 * columnas siguen en el CSV.
 */
function renderLegajosDeNetos(panel, results) {
  const fichas = results.filas.map(f => {
    const recibo = leerRecibo(f, results), resumen = recibo && !f.baja ? resumenDeRecibo(f, recibo) : null, conceptos = (resumen?.causas || []).flatMap(c => c.conceptos.map(x => ({ nombre: x.nombre || c.nombre, dif: x.dif })));
    // El concepto que más empujó para el lado que se movió el neto.
    const sube = f.netoAct > f.netoAnt, mayor = conceptos.filter(x => x.dif > 0 === sube).sort((a, b) => Math.abs(b.dif) - Math.abs(a.dif))[0];
    const persona = results.nombres?.[f.legajo] || '', datos = textoDeLegajo(results.datosLegajo?.[f.legajo], results.period);
    const neto = f.baja ? 'Egreso con liquidación final' : `Neto ${fmtNum(f.netoAct)}`;
    return {
      id: f.legajo, fila: f, recibo, resumen, severity: f.alerta ? 'error' : f.baja ? 'info' : 'ok',
      name: persona || neto,
      ...(f.alerta && mayor && f.netoAnt ? { badge: { text: `${mayor.nombre} ${mayor.dif > 0 ? '+' : ''}${fmtNum(mayor.dif)}` } } : {}),
      // Con el nombre, los dos netos ya están al abrirla.
      context: [datos, persona && f.baja && neto, !f.baja && (!persona || !f.netoAnt) && `En ${periodToLabel(results.mesAnterior)}, ${f.netoAnt ? fmtNum(f.netoAnt) : 'sin neto'}`].filter(Boolean),
      amountLabel: contraMesAnterior('Variación', results), amountTone: f.alerta ? 'error' : undefined,
      amount: f.baja || f.varPct === null || f.varPct === undefined ? '—' : pct(f.varPct),
      body: {
        strip: f.baja ? [{ label: 'Neto del mes', value: f.netoAct }]
          : [{ label: `Neto de ${periodToLabel(results.mesAnterior)}`, value: f.netoAnt || null }, { label: `Neto de ${periodToLabel(results.period)}`, value: f.netoAct, invert: true }],
        conclusion: { tone: f.alerta ? 'warn' : 'ok', title: resumen ? resumen.titulo : f.alerta ? 'Qué lo movió' : 'No se marca', text: resumen ? resumen.motivo.replace(/ %/g, '\u00a0%') : f.obs || 'No varía más que el corte.' },
      },
    };
  });
  const tam = (x) => Math.abs(x.fila.varPct ?? Infinity);
  renderFichasPanel(panel, {
    fichas,
    unitLabel: 'legajos',
    estadoDe: x => (x.fila.alerta ? 'conDif' : 'centavo'),
    noAplica: { margen: 'este control marca o no marca un legajo: no tiene una tolerancia', sinComparar: 'los legajos sin dato salen como hallazgo, con su observación' },
    ordenes: [
      { value: 'variacion', label: 'Los que más varían', compare: (a, b) => Number(b.fila.alerta) - Number(a.fila.alerta) || (tam(a) === tam(b) ? 0 : tam(b) - tam(a)) },
      { value: 'legajo', label: 'Por legajo', compare: (a, b) => String(a.id).localeCompare(String(b.id), 'es', { numeric: true }) },
    ],
    getLabel: x => `${x.id} ${results.nombres?.[x.id] || ''}`.trim(),
    searchLabel: 'Buscar legajo o nombre',
    searchPlaceholder: 'Legajo o nombre…',
    onExport: (exportEl) => menuDeExportar(exportEl, results, columnasDe(results)),
    onOpen: ({ fila, recibo, resumen }, bodyEl) => {
      if (recibo) bodyEl.insertAdjacentHTML('beforeend', `${resumen ? resumenHtml({ ...resumen, aparte: false }, { titulo: false }) : ''}${reciboHtml(recibo)}${comoLoCalculoHtml(fila.obs)}`);
    },
  });
}

/**
 * Los casos de un control, juntos por lo que pasó (D-221). Una Variación de netos de antes de D-220 no guardó la liquidación
 * de cada legajo: sale con esta misma lista.
 */
function renderCasosTab(panel, results, contexto) {
  const columns = columnasDe(results);
  const lista = document.createElement('div');
  if (results.controlId === 'm4p_netos') panel.innerHTML = '<p class="text-muted" style="padding:var(--sp-2) var(--sp-3);">Esta corrida no guardó la liquidación de cada legajo. Volvé a ejecutar el control para verla acá, concepto por concepto.</p>';
  panel.appendChild(lista);
  renderCasosDelPaquete(lista, { results, columns, contexto, unidad: { uno: 'legajo', muchos: 'legajos' },
    onExport: (exportEl) => menuDeExportar(exportEl, results, columns) });
}

function renderM4p(results, container, contexto) {
  if (results.error) {
    container.innerHTML = `<p class="text-muted" style="padding:var(--sp-4);">${esc(results.error)}</p>`;
    return;
  }
  container.innerHTML = '';
  if (results.sinDato) {
    renderVerdict(container, { tone: sinMovimientosDe(results).sinMovimientos ? 'info' : 'warn', title: `${TITULOS[results.controlId]}: no hay nada que medir`, body: esc(results.sinDato) });
    return;
  }
  if (results.filas.length === 0) {
    // Sin filas pero con algo fuera de la cuenta de legajos, o sin nada comparable: la tarjeta no sale verde
    // (summarizeM4p) y este panel tampoco puede decir "nada para revisar".
    const fuera = results.fueraDeLegajo || [];
    const otros = [textoVariasSociedades(results), results.pisoAmarillo ? textoSinMirar(results) : null].filter(Boolean);
    if (results.sinComparables || fuera.length || otros.length) {
      renderVerdict(container, {
        // Sin comparar a nadie = sin controlar (D-118): no es una diferencia, no va en rojo.
        tone: results.sinComparables ? 'info' : 'warn',
        title: `${TITULOS[results.controlId]}: ${results.sinComparables ? 'sin controlar, no se pudo comparar nada' : 'ningún legajo marcado, pero quedó algo para mirar'}`,
        body: esc(fuera.length || otros.length ? [...(fuera.length ? [`Fuera de la cuenta de legajos: ${fuera.join('; ')}.`] : []), ...otros].join(' ') : 'No hubo ningún legajo para comparar: el control no dice nada sobre el mes.'),
      });
      return;
    }
    renderVerdict(container, { tone: 'ok', title: `${TITULOS[results.controlId]}: nada para revisar`, body: esc(['Ningún legajo quedó marcado.', ...(results.notasAceptadas || [])].join(' ')) });
    return;
  }
  const lista = (panel) => (results.conceptosRecibo ? renderLegajosDeNetos(panel, results) : renderCasosTab(panel, results, contexto));
  // Lo que decía la solapa «Resumen» ya está en la tarjeta y en las filas (D-233). Queda en Dotación, que tiene la cuenta de altas y bajas.
  if (results.controlId !== 'm4p_dotacion') { lista(container); return; }
  renderResumenDetalle(container, {
    controlId: results.controlId,
    conDiferencias: results.conteos.alertas > 0 || !!results.fueraDeLegajo?.length,
    defaultTab: 'planilla',
    resumen: (panel) => renderResumenTab(panel, results),
    // El id sigue siendo 'planilla': es a donde llevan los enlaces y lo que cada uno dejó elegido.
    extraTabs: [{ id: 'planilla', label: 'Legajos',
      render: lista }],
  });
}

export const renderM4pNetosResults = renderM4p;
export const renderM4pAportesResults = renderM4p;
export const renderM4pVacacionesResults = renderM4p;
export const renderM4pBancariosResults = renderM4p;
export const renderM4pDotacionResults = renderM4p;
export const renderM4pSobregirosResults = renderM4p;
export const renderM4pVencimientosResults = renderM4p;
export const renderM4pNetosImposiblesResults = renderM4p;
export const renderM4pNegativosResults = renderM4p;
export const renderM4pNovedadesResults = renderM4p;
export const renderM4pForzadosResults = renderM4p;
export const renderM4pDesglosadaResults = renderM4p;
export const renderM4pContribucionesResults = renderM4p;
export const renderM4pAusentismoResults = renderM4p;
export const renderM4pPlanillaNovedadesResults = renderM4p;
export const renderM4pPlanillaAusenciasResults = renderM4p;
export const renderM4pAcreditacionResults = renderM4p;
export const renderM4pSacResults = renderM4p;
export const renderM4pConceptoFaltaResults = renderM4p;
export const renderM4pAumentoSinRetroResults = renderM4p;
export const renderM4pGananciasResults = renderM4p;
export const renderM4pGananciasImpuestoResults = renderM4p;
export const renderM4pGananciasVariacionesResults = renderM4p;
