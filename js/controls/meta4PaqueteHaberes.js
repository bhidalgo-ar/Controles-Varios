// meta4PaqueteHaberes.js — Controles 23, 24 y 25 del paquete de Meta4
//
//   23 SAC liquidado contra recalculado (`m4p_sac`)
//   24 Concepto que falta               (`m4p_concepto_falta`)
//   25 Aumento sin retroactivo          (`m4p_aumento_sin_retro`)
//
// No vienen del script general de controles ADP: son nuevos (D-180). Miran lo
// mismo desde tres lados: lo que se tendría que haber pagado y no está.
//
// Este archivo NO importa `meta4Paquete.js` (ése lo importa a éste): acá viven
// sólo las cuentas. Cada `calcular…` recibe el paquete ya armado
// (`armarPaquete`), el período y las notas de contexto, y devuelve el resultado
// con la misma forma que los demás controles del paquete.
//
// Reglas que no se pueden perder:
//   · Todo se mira hasta el mes controlado: un paquete trae 14 meses, y un pago
//     posterior no puede explicar (ni tapar) lo que faltaba en el mes.
//   · 23: la cuenta es por SEMESTRE, no por mes. El SAC pagado se acumula (la
//     paga, la liquidación final y sus ajustes) y se compara contra la mejor
//     remuneración del semestre con los retroactivos que se le imputaron. Los
//     días salen de las fechas de alta y baja: los que guarda Meta4 vienen mal
//     en muchas liquidaciones finales.
//   · 24: lo que le falta a la mitad o más de los que lo cobraban es una
//     decisión sobre el concepto, no un olvido con un legajo: un solo aviso.
//   · 25: el aumento se da por pagado si lo liquidado de ese mes SE MOVIÓ. No se
//     compara el importe exacto: licencias y vacaciones parten el sueldo.

import { fechaPaquete, numPaquete } from '../parsers/meta4PaqueteParser.js';
import { legajosDeFilas } from './consolidate.js';
import { formatAmount as fmtNum } from '../utils/currency.js';
import { esMesDeSac } from '../utils/dates.js';

// ── Criterios (a la vista, para cambiarlos en un solo lugar) ─────────────────

/** Un importe de menos de un centavo es que no hay. */
const CASI_CERO = 0.01;
/** 23: un peso, el redondeo de cada paga. */
const TOL_PESO = 1;
/** 23: días de diferencia que no se marcan. Hay bases que guardan las unidades con 2 decimales (0,9 días) y otras que toman la baja como primer día no trabajado (1 día). */
export const TOL_DIAS_SAC = 1;
/** 23: hasta cuántos segundos pagos con días se prueban, cada uno por separado y juntos. */
const MAX_SEGUNDAS = 6;
/** 23: hay clientes que pagan como mínimo un mes de SAC a quien trabajó menos de 30 días del semestre. */
const PISO_DIAS_SAC = 30;
export const DIAS_SEMESTRE = 180;
/** Meta4 guarda las unidades con dos decimales. */
const REDONDEO_DIAS = 0.005;
/** 24: meses seguidos en los que se tuvo que cobrar un concepto para decir que falta. */
export const MESES_CONCEPTO = 3;
/** 24: si le falta a esta parte o más de los que lo cobraban, es una decisión sobre el concepto y no un olvido. */
const PARTE_GENERAL = 0.5;
/** 24: a partir de cuántos legajos se puede hablar de "a la mitad le falta". */
const MIN_GENERAL = 3;
/** 24: le falta a pocos de muchos: lo más probable es que sea un olvido. */
const PARTE_OLVIDO = 0.1, MIN_OLVIDO = 10;
/** 25: meses para atrás, además del controlado, en los que se busca un aumento sin pagar. */
export const MESES_AUMENTO = 3;
/** 25: lo liquidado "no se movió" si cambió menos que esto (0,1 %). */
const NO_SE_MOVIO = 0.001;
/** 25: cuántas fórmulas se siguen desde el concepto cargado hasta el haber que lo usa. */
const PASOS_FORMULA = 3;

/**
 * Conceptos del producto Meta4 que usa el 23. Son semilla, no identidad (D-035):
 * la columna sale del catálogo del paquete. Los mismos números están en las 15
 * bases que se miraron el 24/12/2026.
 */
const BASE_SAC = '3600', DIAS_DESCUENTO_SAC = '580', REMUNERATIVO = '5840', NETO = '9000';
/** El total de jubilación del empleado y, para las bases que no lo guardan, sus partes. */
const JUBILACION = ['6005', '6000', '6002', '6003'];
/** Lo que hay clientes que dejan afuera del SAC: el plus vacacional y las vacaciones devengadas, que en el mes de las vacaciones pueden estar dos veces en la base. */
const VACACIONES_EN_BASE = ['3556', '3560'];
/** El SAC de una liquidación final: si está pagado, la relación terminó ahí aunque el reingreso sea al día siguiente. */
const SAC_DE_EGRESO = ['3813', '3823'];
/** Los casos del SAC que el control necesita reconocer después de marcarlos. */
const SIN_VACACIONES = 'sin las vacaciones en la base', FALTA_AJUSTE = 'falta el ajuste del SAC';
/** El SAC pagado y su semestre. Los ajustes (3633 y 3643) lo dicen en el nombre, que cambia por cliente. */
const PAGOS_SAC = { 3613: 1, 3813: 1, 3623: 2, 3823: 2, 3633: null, 3643: null, 3854: null, 3855: null, 3857: null };
/** El mismo número es "Sac Ajuste" en unas bases y la contingencia del SAC en otras: cuentan sólo si el nombre dice ajuste (D-206). */
const SOLO_SI_ES_AJUSTE = ['3854', '3855', '3857'];

// ── Utilidades ───────────────────────────────────────────────────────────────

const idNum = (v) => String(v ?? '').trim().replace(/\.0+$/, '');
const norm = (t) => String(t ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[.\s]+/g, ' ').trim();
function mesMas(period, k) {
  const [a, m] = period.split('-').map(Number);
  const t = a * 12 + (m - 1) + k;
  return `${String(Math.floor(t / 12)).padStart(4, '0')}-${String((t % 12) + 1).padStart(2, '0')}`;
}
const diasDelMes = (a, m) => new Date(Date.UTC(a, m, 0)).getUTCDate();
const ultimoDia = (period) => {
  const [a, m] = period.split('-').map(Number);
  return `${period}-${String(diasDelMes(a, m)).padStart(2, '0')}`;
};
/** Fecha → número de día con meses de 30 (el último día del mes es siempre el 30). */
export function dia30(iso) {
  const [a, m, d] = iso.split('-').map(Number);
  return a * 360 + m * 30 + (d === diasDelMes(a, m) ? 30 : d);
}
/** Importe al centavo, sin el residuo del float (igual que en meta4Paquete.js). */
const centavos = (v) => {
  const s = v < 0 ? -1 : 1;
  return (s * Math.round(Number((Math.abs(v) * 100).toPrecision(12)))) / 100 || 0;
};
const pesos = (v) => fmtNum(centavos(v));
const cant = (v) => v.toLocaleString('es-AR', { maximumFractionDigits: 2 });
const plural = (n, uno, muchos) => `${n} ${n === 1 ? uno : muchos}`;
const mesCorto = (period) => `${period.slice(5)}/${period.slice(0, 4)}`;
/** Paga e imputación de una entrada, como meses. Sin fecha de imputación, es la del pago. */
const mesPago = (t) => t.pago.slice(0, 7);
const mesImput = (t) => (t.imput || t.pago).slice(0, 7);
/** Los meses de `desde` a `hasta`, los dos incluidos. */
function meses(desde, hasta) {
  const out = [];
  for (let m = desde; m <= hasta; m = mesMas(m, 1)) out.push(m);
  return out;
}
/** Hasta 40 legajos, ordenados, para una nota. */
const nombrar = (legajos) => {
  const xs = [...legajos].sort((a, b) => String(a).localeCompare(String(b), 'es', { numeric: true }));
  return `Legajos: ${xs.slice(0, 40).join(', ')}${xs.length > 40 ? ' y otros' : ''}`;
};
/** ¿Terminó su relación a esa fecha y no volvió? */
const egresado = (p, leg, fin) => {
  const fases = p.fases.get(leg) || [];
  return fases.length > 0 && !fases.some(f => (!f.alta || f.alta <= fin) && (!f.baja || f.baja > fin));
};

/** El total "Haberes" del paquete, o el motivo por el que no se puede usar. */
const totalHaberes = (p) => p.totalesPorNombre(n => n === 'haberes')[0];
const chequeoHaberes = (p) => {
  const t = totalHaberes(p);
  return t !== undefined && p.colsQueSumanA(t).size ? null
    : 'no hay un total llamado "Haberes" en los totales del paquete, o ningún concepto suma en él: no se sabe qué conceptos son haberes';
};
/** Semestre de un mes: { ini, fin, clave } (clave: '2026-1'). */
function semestreDe(mes) {
  const a = mes.slice(0, 4), s = Number(mes.slice(5)) <= 6 ? 1 : 2;
  return deClave(`${a}-${s}`);
}
function deClave(clave) {
  const [a, s] = clave.split('-');
  return { clave, ini: `${a}-${s === '1' ? '01' : '07'}`, fin: `${a}-${s === '1' ? '06' : '12'}`, nombre: `${s === '1' ? '1.er' : '2.º'} semestre ${a}` };
}
const chequeoSemestre = (p, period) => {
  const falta = meses(semestreDe(period).ini, period).find(m => !p.tieneMes(m));
  return falta ? `el acumulado no trae pagos de ${falta}: el SAC se recalcula con todo el semestre (hay que pedir el paquete con más meses)` : null;
};

// ── Qué necesita cada control ────────────────────────────────────────────────

export const NECESIDADES_HABERES = {
  m4p_sac: {
    tablas: ['acumulado_largo', 'conceptos', 'fases_alta'], meses: 1, anclas: [],
    chequeos: [
      p => (p.colConcepto(BASE_SAC) ? null : p.faltaConcepto(BASE_SAC, 'base del SAC de cada mes')),
      p => (columnasDeSac(p).length ? null : 'ningún concepto de SAC (3613, 3623, 3813, 3823) graba en el acumulado largo'),
      chequeoSemestre,
    ],
    opcionales: [], pide: [], archivos: [],
  },
  m4p_concepto_falta: {
    tablas: ['acumulado_largo', 'conceptos', 'totales', 'normas'], meses: 1 + MESES_CONCEPTO, anclas: [],
    chequeos: [chequeoHaberes],
    opcionales: [
      { tabla: 'fases_alta', falta: p => !p.tablas.fases_alta,
        sinElla: 'no identifica los egresos: puede marcar a quien egresó en el mes' },
    ],
    pide: [], archivos: [],
  },
  m4p_aumento_sin_retro: {
    tablas: ['acumulado_largo', 'conceptos', 'totales', 'normas', 'val_fase_alta'], meses: 2, anclas: [],
    chequeos: [chequeoHaberes],
    opcionales: [
      { tabla: 'formulas_vigentes', falta: p => !p.hayFormulas,
        sinElla: 'mira sólo los valores cargados en un concepto que se paga directo; no los que se usan dentro de la fórmula de otro' },
      { tabla: 'fases_alta', falta: p => !p.tablas.fases_alta,
        sinElla: 'no distingue un ingreso o un reingreso de un aumento' },
      { tabla: 'val_fase_alta', columna: 'FEC_ULT_ACTUALIZAC', falta: p => !(p.tablas.val_fase_alta || []).some(r => 'FEC_ULT_ACTUALIZAC' in r),
        sinElla: 'no informa cuándo se modificó por última vez el valor cargado' },
    ],
    pide: [], archivos: [],
  },
};

/** Lo que un cliente tiene distinto (se suma a PARAM_DEFS de meta4Parametros.js). */
export const PARAMETROS_HABERES = {
  conceptos_que_pueden_faltar: {
    default: [], tipo: 'conceptos', controles: ['m4p_concepto_falta'],
    label: 'Conceptos que no se cobran todos los meses',
    ayuda: 'Por ejemplo guardias, disponibilidad, adicional nocturno o comisiones. Concepto que falta no los marca. Números de concepto separados por coma.',
  },
};

export const TITULOS_HABERES = {
  m4p_sac: 'SAC liquidado contra recalculado',
  m4p_concepto_falta: 'Concepto que falta',
  m4p_aumento_sin_retro: 'Aumento sin retroactivo',
};

// ── 23 SAC liquidado contra recalculado ──────────────────────────────────────

/** Las columnas del SAC pagado con el semestre que paga cada una (null: el del mes al que se imputó). */
function columnasDeSac(p) {
  const out = [];
  for (const [id, semestre] of Object.entries(PAGOS_SAC)) {
    const col = p.colConcepto(id);
    if (!col) continue;
    if (semestre) { out.push({ id, col, semestre }); continue; }
    const n = norm(p.nombreConcepto(id));
    if (!/\bs ?a ?c\b|aguinald/.test(n)) continue;          // la "paga extra" que el cliente usa para otra cosa
    if (SOLO_SI_ES_AJUSTE.includes(id) && !/ajuste/.test(n)) continue;
    out.push({ id, col, ajuste: /ajuste/.test(n), semestre: /\b1 ?(er|ro|°|º)|primer|semestre 1/.test(n) ? 1 : /\b2 ?(do|°|º)|\bsdo\b|segundo|semestre 2/.test(n) ? 2 : null });
  }
  return out;
}

/** A qué semestre corresponde un pago de SAC: el ajuste del segundo se paga e imputa muchas veces en enero. */
function claveDelPago({ semestre, ajuste }, imput) {
  // Un ajuste que no dice el semestre, en enero o en julio, es del que acaba de cerrar.
  if (ajuste && !semestre && /-0[17]$/.test(imput)) return semestreDe(mesMas(imput, -1)).clave;
  const a = Number(imput.slice(0, 4)), s = Number(imput.slice(5)) <= 6 ? 1 : 2;
  return `${semestre === 2 && s === 1 ? a - 1 : a}-${semestre || s}`;
}

/**
 * Lo que hace falta para reconocer el SAC pagado aparte. `loPropio(entrada)`: el SAC que no es de una liquidación final, y los
 * haberes que no son SAC (la base del SAC y lo remunerativo). `fechas`: los días en que se pagó el SAC sin los haberes del
 * mes, porque de los que cobraron SAC ese día menos de la mitad cobró algo más. En los clientes que lo pagan con la quincena
 * o con la mensual no hay ninguna.
 */
function sacAparte(p, cols) {
  const colBase = p.colConcepto(BASE_SAC), colRem = p.colConcepto(REMUNERATIVO);
  const loPropio = (t) => {
    let sac = 0, egreso = 0;
    for (const c of cols) { const v = t.cols.get(c.col) || 0; if (SAC_DE_EGRESO.includes(c.id)) egreso += v; else sac += v; }
    const rem = colRem ? (t.cols.get(colRem) || 0) - sac - egreso : 0;
    return { sac, haberes: Math.abs(t.cols.get(colBase) || 0) + Math.abs(rem) + Math.abs(egreso) };
  };
  const porFecha = new Map();            // fecha en que se pagó SAC → legajo → { sac, haberes }
  for (const t of p.todasLasEntradas()) if (loPropio(t).sac) porFecha.set(t.pago, new Map());
  for (const t of p.todasLasEntradas()) {
    const dia = porFecha.get(t.pago);
    if (!dia) continue;
    const y = loPropio(t), x = dia.get(t.leg) || { sac: 0, haberes: 0 };
    dia.set(t.leg, { sac: x.sac + y.sac, haberes: x.haberes + y.haberes });
  }
  const fechas = new Set([...porFecha].filter(([, dia]) => {
    const conSac = [...dia.values()].filter(x => Math.abs(x.sac) > CASI_CERO);
    return conSac.filter(x => x.haberes > TOL_PESO).length < conSac.length / 2;
  }).map(([f]) => f));
  return { loPropio, fechas };
}

/**
 * Los días de descuento de aguinaldo de cada mes. Salen de las ausencias del mes y Meta4 los graba en cada paga: si el SAC
 * se pagó aparte, esa paga y la mensual traen los mismos días y se cuentan una sola vez. Si no dicen lo mismo valen los de la
 * que trae más: una licencia cargada tarde puede entrar en una sola (la de noviembre, en la paga del SAC). Las quincenas traen
 * cada una los suyos, igual que una liquidación final, y se suman.
 * `repetidos`: las pagas del SAC que repiten, con lo que decía cada una. `segundas`: las que traen días y no son la primera paga
 * de su mes con haberes o con días. `otra`: los días que trae la otra paga del mes (null: ninguna).
 */
function diasDeDescuento(p, entradas, sem, aparteDe) {
  const colDto = p.colConcepto(DIAS_DESCUENTO_SAC), porMes = new Map();
  for (const t of entradas) {
    const imput = mesImput(t);
    if (!colDto || imput < sem.ini || imput > sem.fin) continue;
    if (!porMes.has(imput)) porMes.set(imput, new Map());
    const k = `${t.pago}|${t.imput}`, { sac, haberes } = aparteDe.loPropio(t), x = porMes.get(imput).get(k) || { pago: t.pago, dias: 0, sac: 0, haberes: 0 };
    porMes.get(imput).set(k, { pago: t.pago, dias: x.dias + (t.cols.get(colDto) || 0), sac: x.sac + sac, haberes: x.haberes + haberes });
  }
  const descuento = new Map(), repetidos = [], segundas = [];
  for (const [mes, pagas] of porMes) {
    const conDias = [...pagas.values()].filter(x => x.dias);
    const aparte = conDias.filter(x => aparteDe.fechas.has(x.pago) && Math.abs(x.sac) > CASI_CERO && x.haberes <= TOL_PESO);
    const otras = conDias.filter(x => !aparte.includes(x)), total = (xs) => xs.reduce((s, x) => s + x.dias, 0);
    // Sin otra paga que los traiga valen los del SAC; si el SAC se pagó aparte dos veces, los de la última.
    const delSac = aparte.filter(x => x.pago === aparte.map(y => y.pago).sort().at(-1));
    const valen = !otras.length ? total(delSac) : !delSac.length ? total(otras) : Math.max(total(otras), total(delSac));
    if (valen) descuento.set(mes, valen);
    for (const x of otras.length ? aparte : aparte.filter(y => !delSac.includes(y))) repetidos.push({ pago: x.pago, dias: x.dias, otra: total(otras.length ? otras : delSac), valen });
    const delMes = [...pagas.values()].filter(x => x.pago.slice(0, 7) === mes && !(aparteDe.fechas.has(x.pago) && x.haberes <= TOL_PESO)).sort((a, b) => a.pago.localeCompare(b.pago));
    const primera = (delMes.find(x => x.haberes > TOL_PESO || x.dias) || delMes[0])?.pago;
    for (const x of otras) {
      if (x.pago.slice(0, 7) !== mes || x.pago <= primera) continue;
      const resto = otras.filter(y => y !== x);
      segundas.push({ mes, pago: x.pago, dias: x.dias, otra: resto.length ? total(resto) : null });
    }
  }
  return { descuento, repetidos, segundas };
}

/**
 * Recalcula el SAC de un legajo en un semestre con lo pagado hasta el mes
 * controlado, y lo compara contra el SAC que se le pagó de ese semestre.
 *
 * SAC = mejor remuneración mensual del semestre / 2 × días / 180 (LCT, art. 121
 * a 123). La remuneración de cada mes es la que guarda Meta4 como base del SAC
 * (concepto 3600), con los retroactivos sumados al mes al que se imputaron.
 */
function recalcularSac(p, leg, sem, period, cols, aparteDe) {
  const colBase = p.colConcepto(BASE_SAC), colRem = p.colConcepto(REMUNERATIVO);
  const entradas = meses(sem.ini, period).flatMap(m => p.entradas(leg, m));
  const colsVac = VACACIONES_EN_BASE.map(id => p.colConcepto(id)).filter(Boolean);
  let pagado = 0, delMes = 0, fechaSac = '', mesEgreso = '9999-99';
  const base = [];                       // { mes, pago, v } de la base del SAC
  const remun = new Map();               // mes → total remunerativo sin SAC
  const { descuento, repetidos, segundas } = diasDeDescuento(p, entradas, sem, aparteDe);
  for (const t of entradas) {
    const imput = mesImput(t);
    let sac = 0;
    for (const c of cols) {
      const v = t.cols.get(c.col) || 0;
      if (!v) continue;
      sac += v;
      if (claveDelPago(c, imput) !== sem.clave) continue;
      pagado += v;
      if (mesPago(t) === period) delMes += v;
      if (SAC_DE_EGRESO.includes(c.id) && imput < mesEgreso) mesEgreso = imput;
      if (t.pago > fechaSac) fechaSac = t.pago;
    }
    if (imput < sem.ini || imput > sem.fin) continue;
    const b = t.cols.get(colBase) || 0;
    if (b) base.push({ mes: imput, pago: t.pago, v: b, vac: colsVac.map(c => t.cols.get(c) || 0) });
    if (colRem) remun.set(imput, (remun.get(imput) || 0) + (t.cols.get(colRem) || 0) - sac);
  }
  /** La remuneración de cada mes, con las filas que pasan la prueba. `valor`: qué se suma de cada una. */
  const porMes = (prueba = () => true, valor = b => b.v) => {
    const out = new Map();
    for (const b of base) if (prueba(b)) out.set(b.mes, (out.get(b.mes) || 0) + valor(b));
    return out;
  };
  /** La mejor remuneración: { mes, v }. */
  const mejor = (prueba, valor) => [...porMes(prueba, valor)].reduce((top, [mes, v]) => (v > top.v ? { mes, v } : top), { mes: '', v: 0 });
  // Los tramos trabajados del semestre: uno, o más si hubo un reingreso. Una fase que empieza al
  // día siguiente de otra (cambio de convenio, pase de empresa) es la misma relación.
  const tramos = [], sueltos = [];       // sueltos: cada fase por su lado, sin unir las seguidas
  const fases = [...(p.fases.get(leg) || [])].filter(x => x.alta).sort((a, b) => a.alta.localeCompare(b.alta));
  // Una contratación anterior que no lleva SAC (una pasantía): la fase nueva arranca la antigüedad de cero (un cambio de convenio la
  // conserva), y en los meses de antes cobró sin base de SAC y sin descuento de jubilación. Con jubilación era un empleado: lo que falta es la base.
  const sinSacAntesDe = (f) => {
    const alta = f.alta.slice(0, 7), colNeto = p.colConcepto(NETO), jub = p.colConcepto(JUBILACION[0]) ? JUBILACION.slice(0, 1) : JUBILACION.slice(1);
    const colsJub = jub.map(id => p.colConcepto(id)).filter(Boolean);
    if (f.antiguedad !== f.alta || alta <= sem.ini || alta > sem.fin || !colNeto || !colsJub.length) return false;
    const antes = meses(sem.ini, mesMas(alta, -1)).flatMap(m => p.entradas(leg, m));
    return antes.some(t => t.cols.get(colNeto) > 0) && !antes.some(t => colsJub.some(c => t.cols.get(c))) && !base.some(b => b.mes < alta);
  };
  const nueva = fases.slice(1).findLast(sinSacAntesDe);
  for (const f of fases) {
    if (nueva && f.alta < nueva.alta) continue;
    const desde = f.alta > `${sem.ini}-01` ? f.alta : `${sem.ini}-01`;
    const hasta = f.baja && f.baja < ultimoDia(sem.fin) ? f.baja : ultimoDia(sem.fin);
    if (desde > hasta) continue;
    sueltos.push({ desde, hasta, antiguedad: f.antiguedad });
    const ult = tramos.at(-1);
    if (ult && dia30(desde) - dia30(ult.hasta) <= 1) { if (hasta > ult.hasta) ult.hasta = hasta; } else tramos.push({ desde, hasta });
  }
  for (const lista of [tramos, sueltos]) for (const t of lista) {
    // Un mes con baja y reingreso toca dos tramos: sus días de descuento se restan una sola vez, en el que termina.
    t.dto = [...descuento].filter(([m]) => lista.find(x => m >= x.desde.slice(0, 7) && m <= x.hasta.slice(0, 7)) === t).reduce((s, [, d]) => s + d, 0);
    t.dias = Math.max(0, dia30(t.hasta) - dia30(t.desde) + 1 - t.dto);
  }
  // La liquidación final cuenta como corte sólo si después de ella siguió otra fase.
  const conCorte = sueltos.length > tramos.length && mesEgreso < sueltos.at(-1).hasta.slice(0, 7);
  return { pagado: centavos(pagado), delMes: centavos(delMes), fechaSac, egreso: '', desdeNueva: !!nueva, tramos, sueltos: conCorte ? sueltos : null,
    antiguedad: sueltos[0]?.antiguedad || '', mejor, porMes, repetidos, segundas,
    remunerativo: Math.max(0, ...remun.values()), conRemun: !!colRem };
}

/** Los grupos que se pueden armar con las pagas dadas, de menos a más pagas (el vacío no). */
function combinaciones(xs) {
  const out = [];
  for (let k = 1; k < 2 ** xs.length; k++) out.push(xs.filter((_, i) => k & (1 << i)));
  return out.sort((a, b) => a.length - b.length);
}

/**
 * Compara y, si no da, dice por qué: cada explicación se prueba rehaciendo la
 * cuenta, no por el parecido. `explicado` es que la app reprodujo el importe
 * liquidado con otra regla; `real`, que con ninguna.
 */
function veredictoSac(r, sem, period) {
  const { pagado, mejor, porMes } = r;
  let { tramos } = r;
  const top = mejor();
  const enTramo = (t, prueba = () => true) => mejor(b => prueba(b) && b.mes >= t.desde.slice(0, 7) && b.mes <= t.hasta.slice(0, 7));
  const enTramos = (ts, prueba, dias = t => t.dias) => (ts.length === 1
    ? (mejor(prueba).v / 360) * dias(ts[0])
    : ts.reduce((s, t) => s + (enTramo(t, prueba).v / 360) * dias(t), 0));
  // Con una liquidación final y un reingreso pegado, cada relación cobra su SAC con su mejor mes.
  if (r.sueltos) tramos = r.sueltos;
  const cuenta = (prueba, dias) => enTramos(tramos, prueba, dias);
  const dias = tramos.reduce((s, t) => s + t.dias, 0);
  const esperado = centavos(cuenta());
  const dif = centavos(pagado - esperado);
  const base = { mejorMes: top.mes, mejorRemun: centavos(top.v), dias, esperado, pagado, delMes: r.delMes, dif };
  const da = (v) => Math.abs(pagado - v) <= TOL_PESO + 1e-6;
  /** Con días que Meta4 redondea a dos decimales, el importe puede correrse unos pesos. */
  const casi = (v) => Math.abs(pagado - v) <= Math.max(TOL_PESO, (top.v / 360) * REDONDEO_DIAS);
  const marcar = (caso, sugerencia, obs, extra = {}) => ({ ...base, alerta: true, caso, sugerencia, obs, ...extra });
  if (!tramos.length) return marcar('sin fechas de alta y baja en el semestre', null, 'El paquete no trae una fase de alta de este legajo que caiga en el semestre: no se pueden contar los días.');
  // Las otras lecturas de la remuneración: sin el plus vacacional, sin las vacaciones devengadas, sin los dos.
  const sinVac = [b => b.v - (b.vac[0] || 0), b => b.v - (b.vac[1] || 0), b => b.v - b.vac.reduce((x, y) => x + y, 0)]
    .map(valor => (tramos.length === 1 ? (mejor(undefined, valor).v / 360) * dias : esperado));
  if (da(esperado)) return { ...base, alerta: false, conVacaciones: sinVac.map(v => !da(v)), caso: '', sugerencia: null, obs: '' };
  // Con reingreso, también vale que el SAC de este mes sea sólo el del último tramo.
  if (tramos.length > 1 && da(centavos((top.v / 360) * dias))) return { ...base, alerta: false, caso: '', sugerencia: null, obs: '' };
  const cuentaTexto = tramos.length > 1 ? tramos.map(t => { const m = enTramo(t); return `${pesos(m.v)} de ${mesCorto(m.mes || sem.ini)} / 360 × ${cant(t.dias)} días`; }).join(' + ') : `${pesos(top.v)} de ${mesCorto(top.mes || sem.ini)} / 360 × ${cant(dias)} días`;
  if (!pagado) {
    return marcar('no cobró SAC', r.egreso ? null : 'real', `No tiene SAC pagado del ${sem.nombre}: recalculado da ${pesos(esperado)} (${cuentaTexto}).`
      + (r.egreso ? ` Se fue el ${r.egreso} y lo pagado hasta ahora no lo trae: está bien si la liquidación final sale en la próxima paga o si pasó a otra empresa que le reconoce la antigüedad.` : ''));
  }

  const antes = cuenta(b => b.pago < r.fechaSac), hasta = cuenta(b => b.pago <= r.fechaSac);
  // El SAC se pagó con lo que había a esa fecha, y después el mejor mes quedó más alto.
  if (dif < 0 && hasta < esperado && (da(hasta) || da(antes)) || (dif < 0 && da(antes) && antes < esperado)) {
    return marcar(FALTA_AJUSTE, period === sem.fin ? 'explicado' : 'real',
      `Coincide con la mejor remuneración ${da(hasta) ? 'hasta' : 'anterior a'} la fecha en que se pagó el SAC (${r.fechaSac}). ${da(hasta) ? 'Después' : 'Con lo que se pagó ese día o después'} quedó un mes mejor (${mesCorto(top.mes)}, ${pesos(top.v)}): falta un ajuste de ${pesos(-dif)}`
        + (period === sem.fin ? ', que suele salir en la liquidación siguiente.' : '.'));
  }
  // El mínimo de un mes, en cada tramo corto por separado: hay quien lo paga sólo en la liquidación final.
  const corto = tramos.find(x => x.dias < PISO_DIAS_SAC && casi(cuenta(undefined, t => (t === x ? PISO_DIAS_SAC : t.dias))));
  if (corto || (tramos.length > 1 && casi(cuenta(undefined, t => Math.max(t.dias, PISO_DIAS_SAC))))) {
    const t = corto || tramos[0];
    // Con pocos días de descuento, pagar 30 es también no haberlos descontado: no se puede saber cuál de los dos fue.
    const sinDto = t.dto && t.dias + t.dto === PISO_DIAS_SAC;
    return marcar('mínimo de un mes', sinDto ? null : 'explicado', `Trabajó ${cant(t.dias)} ${t.dias === 1 ? 'día' : 'días'} ${tramos.length > 1 ? `entre el ${t.desde} y el ${t.hasta}` : 'del semestre'} y se le pagó un mes entero de SAC (30 días). La ley manda el proporcional; hay clientes que pagan ese mínimo.${sinDto ? ` También puede ser que no le descontaron ${t.dto === 1 ? 'el día' : `los ${cant(t.dto)} días`} de descuento de aguinaldo que tiene cargados.` : ''}`);
  }
  // Pase de otra empresa del grupo: el alta es de este semestre, pero la antigüedad viene de antes.
  if (tramos.length === 1 && r.antiguedad && r.antiguedad < tramos[0].desde) {
    const desde = r.antiguedad > `${sem.ini}-01` ? r.antiguedad : `${sem.ini}-01`;
    const conAntiguedad = dia30(tramos[0].hasta) - dia30(desde) + 1 - tramos[0].dto;
    if (da((top.v / 360) * conAntiguedad)) {
      return marcar('contado desde la antigüedad reconocida', 'explicado', `Coincide con ${cant(conAntiguedad)} días, contados desde la antigüedad reconocida (${r.antiguedad}) y no desde el alta (${tramos[0].desde}, ${cant(dias)} días). Está bien si vino de otra empresa que no le liquidó el SAC.`);
    }
  }
  if (da(antes)) {
    return marcar('calculado antes de la liquidación final', null,
      `Coincide con la remuneración de ${mesCorto(mejor(b => b.pago < r.fechaSac).mes)} antes de la liquidación final (${pesos(mejor(b => b.pago < r.fechaSac).v)}): la baja le descontó días de ese mes y el SAC no los tuvo en cuenta.`);
  }
  if (r.conRemun && da((r.remunerativo / 360) * dias)) {
    return marcar('calculado sobre todo lo remunerativo', 'explicado',
      `Coincide con el mejor total de haberes con aporte (${pesos(r.remunerativo)}), no con la base de SAC que guarda Meta4 (${pesos(top.v)}): tiene haberes que no están sumando a esa base.`);
  }
  if (tramos.length === 1) {
    // Otra lectura de la mejor remuneración que da justo lo pagado.
    const nombres = ['el plus vacacional', 'las vacaciones devengadas', 'el plus vacacional y las vacaciones devengadas'];
    const cual = sinVac.findIndex(da);
    const otro = [...porMes()].find(([mes, v]) => mes !== top.mes && da((v / 360) * dias));
    if (cual >= 0) {
      return marcar(SIN_VACACIONES, 'explicado', `Coincide si de la remuneración de cada mes se saca lo que suman ${nombres[cual]}, que están en la base que guarda Meta4 (${mesCorto(top.mes)}, ${pesos(top.v)}).`
        + (otro ? ` También coincide con la remuneración de ${mesCorto(otro[0])} (${pesos(otro[1])}).` : ''), { cual });
    }
    if (otro) {
      return marcar('calculado sobre un mes que no es el mejor', null, `Coincide con la remuneración de ${mesCorto(otro[0])} (${pesos(otro[1])}), y la más alta es la de ${mesCorto(top.mes)} (${pesos(top.v)}): ${pesos(-dif)} menos. Pasa cuando la fórmula del cliente elige el mes sumando también lo no remunerativo.`);
    }
  }
  // El redondeo de un día vale sólo si hay días para contar: con el semestre entero, la diferencia es de importe.
  const valorDia = top.v / 360;
  if (dias < DIAS_SEMESTRE && valorDia && Math.abs(dif) <= valorDia * TOL_DIAS_SAC + TOL_PESO) {
    return { ...base, alerta: false, porDias: true, caso: '', sugerencia: null, obs: `Difiere en ${cant(Math.abs(dif) / valorDia)} días: redondeo de las unidades o cómo se cuenta el día de la baja.` };
  }
  // Los días que trae un segundo pago del mes y Meta4 no contó. Si la otra paga del mes también trae días pueden ser los mismos, y ahí
  // está bien no repetirlos: con las cantidades solas no se sabe, y se dice para que lo miren en la licencia.
  if (tramos.length === 1 && r.segundas.length && r.segundas.length <= MAX_SEGUNDAS) {
    const [t] = tramos, corridos = dia30(t.hasta) - dia30(t.desde) + 1 - t.dto, NO_CONTO = 'no contó los días de un segundo pago';
    const trasLaBaja = (x) => t.hasta.slice(0, 7) === x.mes && x.dias > 0 && dia30(ultimoDia(x.mes)) - dia30(t.hasta) === x.dias;
    const DONDE = 'Miralo en las fechas de la licencia.';
    // Una licencia hasta fin de mes que se corta con la baja: la mensual la descontó entera y la final trae los días de la baja en adelante.
    const deLaFinal = r.segundas.find(x => trasLaBaja(x) && x.otra >= x.dias && da((top.v / 360) * (corridos + 2 * x.dias)));
    if (deLaFinal) {
      const n = cant(deLaFinal.dias);
      return marcar(NO_CONTO, null, `Coincide con ${cant(corridos + 2 * deLaFinal.dias)} días. El pago del ${deLaFinal.pago} trae ${n} días de descuento de aguinaldo, los mismos que van de la baja (${t.hasta}) a fin de mes. `
        + `Si la mensual ya había descontado hasta fin de mes, está bien no restarlos otra vez. ${DONDE}`);
    }
    const dan = combinaciones(r.segundas).filter(g => da((top.v / 360) * Math.max(0, corridos + g.reduce((s, x) => s + x.dias, 0))));
    if (dan.length) {
      const cuales = dan[0].map(x => `${x.dias < 0 ? 'la devolución de ' : ''}${cant(Math.abs(x.dias))} ${Math.abs(x.dias) === 1 ? 'día' : 'días'} del pago del ${x.pago}`).join(', ');
      const dudosos = dan[0].some(x => x.otra !== null || trasLaBaja(x));
      return marcar(NO_CONTO, dudosos ? null : 'real', `Se pagó ${pesos(Math.abs(dif))} ${dif > 0 ? 'de más' : 'de menos'} que el recalculado. Coincide si no se cuentan días de descuento de aguinaldo que trae un segundo pago del mes: ${cuales}.`
        + (dudosos ? ` Si son los mismos días que ya trae la otra paga${dan[0].some(trasLaBaja) ? ', o los que siguen a la baja' : ''}, está bien; si son otros, faltó contarlos. ${DONDE}` : ' Ninguna otra paga del mes los trae.')
        + (dan.length > 1 ? ' Hay más de una combinación de pagos que da lo mismo.' : ''));
    }
  }
  const conDto = tramos.reduce((s, t) => s + t.dto, 0);
  if (conDto && da(cuenta(undefined, t => t.dias + t.dto))) {
    return marcar('sin descontar los días', 'real', `Coincide si no se le descuentan los ${cant(conDto)} días de descuento de aguinaldo que tiene cargados.`);
  }
  return marcar(dif > 0 ? 'SAC de más' : 'SAC de menos', 'real',
    `Se pagó ${pesos(Math.abs(dif))} ${dif > 0 ? 'de más' : 'de menos'}: ${pesos(pagado)} contra ${pesos(esperado)} recalculado (${cuentaTexto}).${tramos.length === 1 && dias > 0 ? ` Lo pagado equivale a una remuneración de ${pesos((pagado / dias) * 360)}.` : ''}`);
}

/**
 * 23: a quién se mira en el mes.
 *   · Quien tiene SAC pagado en el mes, del semestre que sea.
 *   · En junio y en diciembre, además, todo el que cobró en el mes y tiene remuneración en el semestre; y en
 *     cualquier mes, quien se fue y cobró: la liquidación final lleva el SAC proporcional.
 *   · En enero y en julio, a todos por el semestre que cerró, pero sólo para ver si quedó pendiente un ajuste.
 *   · Quien cobró en el mes un retroactivo imputado a un semestre ya cerrado: si le subió el mejor mes, el SAC se ajusta.
 */
export function calcularSac(p, period, notasBase = []) {
  const cols = columnasDeSac(p);
  const colBase = p.colConcepto(BASE_SAC);
  const colRem = p.colConcepto(REMUNERATIVO);
  const actual = semestreDe(period);
  const filas = [];
  const sinBase = [];
  let sinAjuste = '';
  let sinHistoria = 0, conSac = 0, porDias = 0;
  const aparteDe = sacAparte(p, cols), diasUnaVez = new Set(), diasDistintos = new Set();   // a quiénes el SAC pagado aparte les repite los días de descuento
  const desdeNueva = new Set();            // a quiénes no se les cuentan los días de una contratación anterior sin SAC
  const conVacaciones = [0, 0, 0];         // cuántos cobraron el SAC con el plus, con las devengadas o con alguno de los dos adentro
  const evaluados = new Set();
  for (const leg of p.liquidados(period)) {
    const claves = new Set();
    let cobroSac = false, remunerativo = 0;
    for (const t of p.entradas(leg, period)) {
      const imput = mesImput(t);
      for (const c of cols) if (Math.abs(t.cols.get(c.col) || 0) > CASI_CERO) { claves.add(claveDelPago(c, imput)); cobroSac = true; }
      const b = t.cols.get(colBase) || 0;
      if (colRem) remunerativo += t.cols.get(colRem) || 0;
      if (Math.abs(b) > CASI_CERO && imput < actual.ini) claves.add(semestreDe(imput).clave);
    }
    const egreso = egresado(p, leg, ultimoDia(period)) ? p.fases.get(leg).map(f => f.baja).filter(Boolean).sort().at(-1) : '';
    const seMira = period === actual.fin || egreso >= `${actual.ini}-01`;
    // Alcanza con tener base en algún mes del semestre: el de la baja puede ser de licencia.
    const conBase = seMira && meses(actual.ini, period).some(m => p.entradas(leg, m).some(t => (t.cols.get(colBase) || 0) > CASI_CERO));
    if (conBase) claves.add(actual.clave);
    if (cobroSac) conSac++;
    else if (seMira && !conBase && remunerativo > CASI_CERO) sinBase.push(leg);
    // El mes siguiente al cierre se vuelve a mirar el semestre, sólo por el ajuste que quedó pendiente.
    const cerrado = semestreDe(mesMas(period, -1)).clave;
    const porElAjuste = period === actual.ini && !claves.has(cerrado) ? cerrado : null;
    if (porElAjuste) claves.add(porElAjuste);
    for (const clave of [...claves].sort()) {
      const sem = deClave(clave);
      if (!meses(sem.ini, sem.fin < period ? sem.fin : period).every(m => p.tieneMes(m))) { if (clave === porElAjuste) sinAjuste = sem.nombre; else sinHistoria++; continue; }
      const r = recalcularSac(p, leg, sem, period, cols, aparteDe);
      const v = veredictoSac({ ...r, egreso }, sem, period);
      if (clave === porElAjuste && v.caso !== FALTA_AJUSTE) continue;
      if (r.desdeNueva) desdeNueva.add(leg);
      if (r.repetidos.length) diasUnaVez.add(leg);
      // Si las dos pagas no dicen lo mismo, se muestra la cuenta con cada una y se nombra al legajo aunque cierre: no se puede saber cuál está bien.
      for (const x of r.repetidos.filter(y => y.dias !== y.otra)) {
        diasDistintos.add(leg);
        const noUsa = x.dias === x.valen ? x.otra : x.dias;
        v.obs = [v.obs, `La paga del SAC (${x.pago}) tiene ${cant(x.dias)} días de descuento de aguinaldo y la otra del mes ${cant(x.otra)}: la cuenta usa ${cant(x.valen)}.`
          + (r.tramos.length === 1 ? ` Con ${cant(noUsa)} daría ${pesos((v.mejorRemun / 360) * Math.max(0, v.dias + x.valen - noUsa))}.` : '')].filter(Boolean).join(' ');
      }
      if (v.porDias) porDias++;
      (v.conVacaciones || []).forEach((x, i) => { if (x) conVacaciones[i]++; });
      evaluados.add(leg);
      filas.push({ legajo: leg, semestre: sem.nombre, ...v });
    }
  }
  // Si a otros les pagaron el SAC con las vacaciones adentro, no es el criterio del cliente: lo tiene que mirar alguien.
  for (const f of filas) {
    const n = f.caso === SIN_VACACIONES ? conVacaciones[f.cual] : 0;
    if (!n) continue;
    f.sugerencia = null;
    f.obs += ` ${n === 1 ? 'A otro legajo' : `A otros ${n} legajos`} de este mes sí se ${n === 1 ? 'le' : 'les'} pagó con eso adentro.`;
  }
  const notas = [...notasBase];
  const nombres = cols.map(c => `${c.id} ${p.nombreConcepto(c.id)}`.trim()).join(', ');
  const base = { controlId: 'm4p_sac', period, filas, notas, parametrosCliente: [] };
  if (!filas.length && !sinHistoria) {
    return { ...base, conteos: { evaluados: 0, alertas: 0 }, sinMovimientos: !esMesDeSac(period), sinDato: `nadie cobró SAC en el mes, ni un retroactivo de un semestre ya cerrado (se buscó en ${nombres}).` };
  }
  filas.sort((a, b) => Number(b.alerta) - Number(a.alerta) || Math.abs(b.dif) - Math.abs(a.dif) || String(a.legajo).localeCompare(String(b.legajo), 'es', { numeric: true }));
  notas.push(`SAC recalculado = mejor remuneración mensual del semestre / 360 × días (LCT, art. 121 a 123; la validación legal es de un profesional). La remuneración de cada mes es la base del SAC que guarda Meta4 (concepto ${BASE_SAC}), con los retroactivos en el mes al que se imputaron. `
    + `Si a esa base le falta sumar un concepto, este control no lo ve.`);
  notas.push(`SAC pagado: todo lo del semestre hasta el mes controlado (${nombres}). Días: de las fechas de alta y baja, con meses de 30, menos los días de descuento de aguinaldo (concepto ${DIAS_DESCUENTO_SAC}).`);
  if (diasUnaVez.size) notas.push(`${plural(diasUnaVez.size, 'legajo cobró', 'legajos cobraron')} el SAC en una paga aparte que repite los días de descuento de aguinaldo de otra del mismo mes: se cuentan una sola vez. ${nombrar(diasUnaVez)}.`);
  if (diasDistintos.size) notas.push(`En ${plural(diasDistintos.size, 'legajo', 'legajos')} la paga del SAC y la otra del mes no dicen los mismos días de descuento de aguinaldo. La cuenta usa los de la que trae más; fijate cuál es la correcta, aunque no salga marcado. ${nombrar(diasDistintos)}.`);
  if (porDias) notas.push(`${plural(porDias, 'legajo difiere', 'legajos difieren')} en ${TOL_DIAS_SAC} día o menos, sin tener el semestre entero, y no se ${porDias === 1 ? 'marca' : 'marcan'}: redondeo de las unidades o cómo cuenta el cliente el día de la baja.`);
  if (desdeNueva.size) notas.push(`${plural(desdeNueva.size, 'legajo empezó', 'legajos empezaron')} en el semestre una contratación nueva, con la antigüedad de cero, después de otra sin jubilación ni base de SAC (por ejemplo, una pasantía): los días se cuentan desde la nueva. ${nombrar(desdeNueva)}.`);
  if (sinAjuste) notas.push(`No se miró si quedó pendiente algún ajuste de SAC del ${sinAjuste}: el paquete no trae todos los meses.`);
  if (sinBase.length) notas.push(`Para mirar a mano: ${plural(sinBase.length, 'legajo cobró haberes', 'legajos cobraron haberes')} con aporte en ${period === actual.fin ? 'el mes' : 'el mes en que se ' + (sinBase.length === 1 ? 'fue' : 'fueron')}, y no hay SAC ni base de SAC guardada en Meta4. Está bien si se trata de pasantes. ${nombrar(sinBase)}.`);
  if (sinHistoria) notas.push(`${plural(sinHistoria, 'legajo cobró', 'legajos cobraron')} SAC o un retroactivo de un semestre que el paquete no trae entero: no se pudo recalcular.`);
  const alertas = new Set(filas.filter(f => f.alerta).map(f => f.legajo)).size;
  return {
    ...base, legajosAlerta: legajosDeFilas(filas),
    ...(sinHistoria ? { sinControlar: sinHistoria, fueraDeLegajo: [`${plural(sinHistoria, 'legajo', 'legajos')} con SAC de un semestre que el paquete no trae entero`] } : {}),
    ...(!evaluados.size ? { sinComparables: true } : {}),
    fichas: [
      { label: 'Con SAC pagado en el mes', value: conSac },
      { label: 'Diferencia total', value: pesos(filas.filter(f => f.alerta).reduce((s, f) => s + f.dif, 0)), sub: 'pagado menos recalculado, de los marcados' },
    ],
    conteos: { evaluados: evaluados.size, alertas },
  };
}

// ── 24 Concepto que falta ────────────────────────────────────────────────────

/**
 * Lo que va y viene por su naturaleza, por el nombre del concepto: horas extras,
 * vacaciones y enfermedad (los mismos que Variación de netos saca de lo
 * habitual), feriados, suspensiones, licencias, SAC, anticipos de sueldo, retroactivos y
 * los descuentos que restan dentro de los haberes.
 */
const NO_ES_HABITUAL = /\b(horas?|hs)\b.*\b(50|100|200)\b|horas? extra|\bhs ?extra|suplementari|esfuerzo extraord|sobretiempo|vacacion|enfermedad|accidente|\bart\b(?! ?\d)|feriad|\btrab\w* fin (de )?sem|franco|horas? caida|suspen|\bsusp\b|\b223\b|licencia|excedencia|(?<!sala )matern|\bs ?a ?c\b|aguinald|anticip(?!\w* (de )?(comision|paritari|suma))|retroact|\bajuste|^dto|descuento|dias no trab|inasist|ausen|redondeo/;
/** El premio por presentismo se pierde con una ausencia: no es un olvido. */
const DEPENDE_DE_ASISTIR = /\bpresent|asist|puntual/;
/** Lo que depende de lo que se trabajó o se vendió en el mes: puede no haber correspondido. */
const ES_VARIABLE = /anticip|guardia|nocturn|comision|disponibilidad|\bbono|premio|incentiv|productiv/;
/** Haberes que dicen que el legajo no trabajó parte del mes. */
const DICE_AUSENCIA = /enfermedad|accidente|licencia|excedencia|(?<!sala )matern|suspen|inasist|ausen|dias no trab|\bart\b(?! ?\d)/;

/**
 * 24: para cada legajo que sigue en la empresa, los haberes que cobró en los
 * tres meses anteriores y este mes no. Se mira lo imputado a cada mes; un
 * concepto que se paga siempre imputado al mes anterior (comisiones) se mira
 * por mes de pago.
 */
export function calcularConceptoFalta(p, period, notasBase = []) {
  const nombresDe = (col) => p.conceptosDeColumna(col).map(c => String(c.NOMBRE_LARGO ?? '').trim()).filter(Boolean);
  const conNumero = (col) => {
    const cs = p.conceptosDeColumna(col);
    return cs.length ? cs.slice(0, 2).map(c => `${idNum(c.ID_CONCEPTO)} ${String(c.NOMBRE_LARGO ?? '').trim()}`).join(' / ') : col;
  };
  const haberes = [...p.colsQueSumanA(totalHaberes(p))].filter(c => p.colsRl.has(c)).sort();
  const seMiran = haberes.filter(col => !nombresDe(col).some(n => NO_ES_HABITUAL.test(norm(n))));
  const parametrosCliente = [];
  const ausencias = haberes.filter(col => nombresDe(col).some(n => DICE_AUSENCIA.test(norm(n))));
  const previos = Array.from({ length: MESES_CONCEPTO }, (_, k) => mesMas(period, -(k + 1)));
  const fin = ultimoDia(period);

  const cobran = new Map();              // columna → legajos que la cobraban los tres meses
  const faltan = new Map();              // columna → [{ leg, ultimo }]
  const deLegajo = new Map();            // legajo → { nuevos, ausente }
  const cuentas = new Map();             // legajo → sus conceptos de todos los meses, con lo del mes anterior y lo de éste
  let egresos = 0, sinHistoria = 0, evaluados = 0;
  for (const leg of p.liquidados(period)) {
    if (egresado(p, leg, fin)) { egresos++; continue; }
    // imputado: mes → columna → lo de ese mes; pagado: por mes de pago. `antes` es lo imputado con lo pagado hasta el
    // mes anterior: lo que este mes se paga de octubre no puede decir que en octubre "ya lo cobraba" (comisiones).
    const imputado = new Map(), pagado = new Map(), antes = new Map();
    const sumar = (mapa, mes, cols) => {
      if (!mapa.has(mes)) mapa.set(mes, new Map());
      const m = mapa.get(mes);
      for (const [c, v] of cols) m.set(c, (m.get(c) || 0) + v);
    };
    for (const m of [...previos, period]) for (const t of p.entradas(leg, m)) { sumar(imputado, mesImput(t), t.cols); sumar(pagado, m, t.cols); if (m !== period) sumar(antes, mesImput(t), t.cols); }
    if (!previos.every(m => pagado.has(m)) || !haberes.some(c => pagado.get(period)?.get(c))) { sinHistoria++; continue; }
    evaluados++;
    cuentas.set(leg, []);
    const de = (mapa, mes, col) => mapa.get(mes)?.get(col) || 0;
    const varian = new Set(p.usarParam('conceptos_que_pueden_faltar', parametrosCliente, leg, period).map(id => p.colConcepto(id)));
    const siempre = (mapa, col) => previos.every(m => de(mapa, m, col) > CASI_CERO);
    for (const col of seMiran) {
      if (varian.has(col)) continue;
      const mapa = siempre(antes, col) ? imputado : siempre(pagado, col) ? pagado : null;
      if (!mapa) continue;
      cobran.set(col, (cobran.get(col) || 0) + 1);
      cuentas.get(leg).push([conNumero(col), centavos(de(mapa, previos[0], col)), centavos(de(mapa, period, col))]);
      if (Math.abs(de(mapa, period, col)) > CASI_CERO) continue;
      if (!faltan.has(col)) faltan.set(col, []);
      faltan.get(col).push({ leg, ultimo: de(mapa, previos[0], col) });
      if (!deLegajo.has(leg)) {
        deLegajo.set(leg, {
          ausente: ausencias.filter(c => Math.abs(de(imputado, period, c)) > CASI_CERO).map(conNumero),
          nuevos: seMiran.filter(c => de(imputado, period, c) > CASI_CERO && previos.every(m => !de(pagado, m, c))).map(c => ({ col: c, v: de(imputado, period, c) })),
        });
      }
    }
  }

  const filas = [];
  const generales = [];
  for (const [col, xs] of faltan) {
    const n = cobran.get(col), concepto = conNumero(col);
    if (n >= MIN_GENERAL && xs.length / n >= PARTE_GENERAL) {
      generales.push(concepto);
      xs.sort((a, b) => String(a.leg).localeCompare(String(b.leg), 'es', { numeric: true }));
      filas.push({ legajo: '', quien: `Concepto ${concepto}`, concepto, ultimo: null, faltaA: `${xs.length} de ${n}`, alerta: false, aviso: true, sugerencia: null, caso: '',
        obs: `Le falta a ${xs.length} de los ${n} que lo cobraban todos los meses: parece una decisión sobre el concepto (terminó, se reemplazó o se paga aparte). Confirmalo una vez para todos. `
          + `Legajos: ${xs.slice(0, 40).map(x => x.leg).join(', ')}${xs.length > 40 ? ' y otros' : ''}.` });
      continue;
    }
    for (const { leg, ultimo } of xs) {
      const d = deLegajo.get(leg);
      const nombre = nombresDe(col).map(norm).join(' ');
      const reemplazo = d.nuevos.find(x => x.v >= ultimo * 0.8 && x.v <= ultimo * 1.25);
      let sugerencia = n >= MIN_OLVIDO && xs.length / n <= PARTE_OLVIDO ? 'real' : null;
      let obs = `Lo cobró los ${MESES_CONCEPTO} meses anteriores (${pesos(ultimo)} en ${mesCorto(previos[0])}) y este mes no.`;
      let caso = 'cobrado los tres meses anteriores y este mes no';
      if (DEPENDE_DE_ASISTIR.test(nombre) && d.ausente.length) {
        sugerencia = 'explicado'; caso = 'premio perdido en un mes con ausencias';
        obs += ` En el mes tiene ausencias (${d.ausente.slice(0, 2).join(', ')}).`;
      } else if (reemplazo) {
        // Con el mismo importe es el mismo pago en otro concepto; con uno parecido, lo tiene que mirar alguien.
        sugerencia = Math.abs(reemplazo.v - ultimo) <= ultimo * 0.01 ? 'explicado' : null; caso = 'aparece otro concepto en su lugar';
        obs += ` En su lugar puede estar ${conNumero(reemplazo.col)} (${pesos(reemplazo.v)}), que no cobraba.`;
      } else {
        if (d.ausente.length) { sugerencia = null; obs += ` En el mes tiene ausencias (${d.ausente.slice(0, 2).join(', ')}).`; }
        if (ES_VARIABLE.test(nombre) && !DEPENDE_DE_ASISTIR.test(nombre)) { sugerencia = null; obs += ' Es un concepto variable: puede no haberle correspondido.'; }
        if (n > 1) obs += n - xs.length ? ` Otros ${n - xs.length} lo siguen cobrando.` : ` Le pasó a los ${n} que lo cobraban.`;
      }
      filas.push({ legajo: leg, concepto, ultimo: centavos(ultimo), faltaA: `${xs.length} de ${n}`, parte: xs.length / n, alerta: true, sugerencia, caso, obs });
    }
  }
  const orden = { real: 0, explicado: 2 };
  filas.sort((a, b) => Number(b.alerta) - Number(a.alerta) || (orden[a.sugerencia] ?? 1) - (orden[b.sugerencia] ?? 1)
    || (a.parte ?? 1) - (b.parte ?? 1) || String(a.legajo).localeCompare(String(b.legajo), 'es', { numeric: true }));
  const notas = [...notasBase];
  notas.push(`Haberes que el legajo cobró en ${previos.map(mesCorto).reverse().join(', ')} y no en ${mesCorto(period)}. Se miran ${seMiran.length} conceptos que suman al total "Haberes"; `
    + `por su nombre quedan afuera los que van y vienen: horas extras, vacaciones, enfermedad, licencias, feriados, francos, suspensiones, SAC, anticipos de sueldo, retroactivos y descuentos (${haberes.length - seMiran.length}).`);
  notas.push(`Un concepto que le falta a la mitad o más de los que lo cobraban (con ${MIN_GENERAL} o más) sale como un solo aviso y no cuenta por legajo.`);
  if (egresos || sinHistoria) notas.push(`No se miran: ${plural(egresos, 'egreso', 'egresos')} y ${plural(sinHistoria, 'legajo', 'legajos')} sin haberes en el mes o sin pagos en los ${MESES_CONCEPTO} meses anteriores (ingresos).`);
  const conAlerta = new Set(filas.filter(f => f.alerta).map(f => f.legajo)), alertas = conAlerta.size;
  const miradas = [...cuentas].filter(([leg]) => !conAlerta.has(leg)).map(([leg, cuenta]) => {
    const sin = cuenta.filter(([, , hoy]) => Math.abs(hoy) <= CASI_CERO).map(([c]) => c);
    return { legajo: leg, cuenta, dice: !cuenta.length ? 'No tiene conceptos que haya cobrado todos los meses'
      : sin.length ? `Este mes no cobró ${sin.join(' ni ')}, que le falta a la mitad o más`
        : `Este mes también cobró ${cuenta.length === 1 ? `${cuenta[0][0]}, el que cobra` : `los ${cuenta.length} conceptos que cobra`} todos los meses` };
  });
  return {
    controlId: 'm4p_concepto_falta', period, filas, miradas, columnasMiradas: ['Concepto', mesCorto(previos[0]), mesCorto(period)], notas, parametrosCliente,
    fueraDeLegajo: generales.length ? [`${plural(generales.length, 'concepto que le falta', 'conceptos que les faltan')} a la mitad o más de los que ${generales.length === 1 ? 'lo' : 'los'} cobraban`] : [],
    legajosAlerta: legajosDeFilas(filas),
    fichas: [{ label: 'Conceptos que faltan', value: faltan.size, sub: `${generales.length} de forma general` }],
    conteos: { evaluados, alertas },
  };
}

// ── 25 Aumento sin retroactivo ───────────────────────────────────────────────

/** Concepto → conceptos que lo usan en su fórmula vigente. */
function usadoPor(p) {
  const out = new Map();
  if (!p.hayFormulas) return out;
  for (const id of p.conceptos.keys()) {
    for (const ref of p.referencias(id)) {
      const r = String(Number(ref));
      if (r === id) continue;
      if (!out.has(r)) out.set(r, new Set());
      out.get(r).add(id);
    }
  }
  return out;
}

/** Un haber que por su nombre paga una diferencia de otro mes. */
const PAGA_DIFERENCIA = /retroact|\bretro\b|\bdif\b|diferencia|\bajuste/;

/**
 * 25: valores cargados en la fase de alta (sueldo, compensación total) con
 * vigencia en el mes o en los tres anteriores. El aumento está pagado si lo
 * liquidado para el mes de la vigencia, con los retroactivos pagados hasta hoy,
 * es el valor nuevo o subió al menos la mitad del aumento. Si bajó o subió
 * menos (días, horas, ausencias) no se puede saber y se cuenta aparte. Si quedó
 * igual al mes anterior, hay dos casos: el mes
 * controlado (se cargó después de liquidar) y un mes anterior cuya paga subió
 * después sin que nadie pagara la diferencia.
 */
export function calcularAumentoSinRetro(p, period, notasBase = []) {
  const haberes = p.colsQueSumanA(totalHaberes(p));
  const usan = usadoPor(p);
  const destino = new Map();
  /** Los haberes donde se ve un valor cargado: el propio concepto o, siguiendo las fórmulas, los primeros haberes que lo usan. */
  const haberesDe = (idc) => {
    if (destino.has(idc)) return destino.get(idc);
    const propia = p.colConcepto(idc);
    let cols = propia && haberes.has(propia) ? [propia] : [];
    const vistos = new Set([idc]);
    let frente = [idc];
    for (let k = 0; !cols.length && k < PASOS_FORMULA && frente.length; k++) {
      frente = [...new Set(frente.flatMap(x => [...(usan.get(x) || [])]))].filter(x => !vistos.has(x));
      frente.forEach(x => vistos.add(x));
      cols = [...new Set(frente.map(x => p.colConcepto(x)).filter(c => c && haberes.has(c)))];
    }
    destino.set(idc, cols);
    return cols;
  };
  const diferencias = [...haberes].filter(c => p.conceptosDeColumna(c).some(x => PAGA_DIFERENCIA.test(norm(x.NOMBRE_LARGO))));

  const cargados = new Map();            // legajo|concepto → filas con vigencia
  const cont = { ilegibles: 0, sinHaber: new Map(), sinPrevio: new Set(), sinPaga: new Set(), seMovioDistinto: new Set() };
  const liquidados = new Set(p.liquidados(period));
  for (const r of p.tablas.val_fase_alta || []) {
    const leg = p.keyFn(r.ID_EMPLEADO), idc = idNum(r.ID_CONCEPTO), desde = fechaPaquete(r.FEC_INICIO), valor = numPaquete(r.VALOR);
    if (!liquidados.has(leg)) continue;
    if (!desde || valor === null) { cont.ilegibles++; continue; }
    const k = `${leg}|${idc}`;
    if (!cargados.has(k)) cargados.set(k, { leg, idc, xs: [] });
    cargados.get(k).xs.push({ desde, hasta: fechaPaquete(r.FEC_FIN), valor, modificado: fechaPaquete(r.FEC_ULT_ACTUALIZAC) });
  }

  // Lo liquidado, por legajo: mes de imputación → suma de esas columnas, con lo pagado hasta el mes controlado.
  const ventana = Array.from({ length: MESES_AUMENTO + 1 }, (_, k) => mesMas(period, -k));
  const historia = meses(mesMas(period, -(MESES_AUMENTO + 1)), period);
  const cacheEntradas = new Map();
  const entradasDe = (leg) => {
    if (!cacheEntradas.has(leg)) cacheEntradas.set(leg, historia.flatMap(m => p.entradas(leg, m)));
    return cacheEntradas.get(leg);
  };
  const imputadoA = (leg, mes, cols) => entradasDe(leg).filter(t => mesImput(t) === mes).reduce((s, t) => s + cols.reduce((x, c) => x + (t.cols.get(c) || 0), 0), 0);

  const filas = [];
  const conAumento = new Set();
  for (const { leg, idc, xs } of cargados.values()) {
    for (const mes of ventana) {
      const nuevo = xs.filter(x => x.desde.slice(0, 7) === mes).sort((a, b) => b.desde.localeCompare(a.desde))[0];
      if (!nuevo) continue;
      const anterior = mesMas(mes, -1);
      if ((p.fases.get(leg) || []).some(f => f.alta && f.alta.slice(0, 7) === mes)) continue;       // ingreso o reingreso
      const viejo = xs.filter(x => x !== nuevo && x.desde < nuevo.desde && (!x.hasta || x.hasta.slice(0, 7) >= anterior)).sort((a, b) => b.desde.localeCompare(a.desde))[0];
      if (viejo && nuevo.valor <= viejo.valor) continue;
      const cols = haberesDe(idc);
      if (!cols.length) { cont.sinHaber.set(idc, (cont.sinHaber.get(idc) || 0) + 1); continue; }
      if (!p.tieneMes(anterior)) continue;
      const pagoAntes = imputadoA(leg, anterior, cols), pagoMes = imputadoA(leg, mes, cols);
      if (pagoAntes <= CASI_CERO || pagoMes <= CASI_CERO) { cont.sinPaga.add(leg); continue; }
      const pagoHoy = mes === period ? pagoMes : imputadoA(leg, period, cols);
      // El valor nuevo ya está en la paga: no hay nada que reclamar, aunque el mes anterior también lo haya cobrado.
      const esElNuevo = (v) => Math.abs(v - nuevo.valor) <= TOL_PESO;
      let pagado = null, pct = null;                    // pagado: true, false o null (no se puede saber)
      const colPropia = p.colConcepto(idc);             // el sueldo de la ficha queda guardado aunque la paga sea por menos días
      if (esElNuevo(pagoMes) || (colPropia && entradasDe(leg).some(t => mesImput(t) === mes && esElNuevo(t.cols.get(colPropia) || 0)))) pagado = true;
      else if (viejo?.valor > 0) {
        pct = nuevo.valor / viejo.valor - 1;
        const subio = pagoMes / pagoAntes - 1;
        if (pagoAntes * pct <= TOL_PESO || subio >= pct / 2) pagado = true;
        else if (Math.abs(subio) < Math.min(NO_SE_MOVIO, pct / 2)) pagado = false;
      } else if (mes !== period && esElNuevo(pagoHoy)) {
        // Sin el valor anterior (el paquete trae sólo los últimos) lo dice la paga: hoy cobra el valor nuevo y ese mes no.
        if (Math.abs(pagoMes / pagoAntes - 1) < NO_SE_MOVIO && pagoHoy > pagoMes) { pagado = false; pct = pagoHoy / pagoMes - 1; }
      }
      if (pagado === null) {
        if (viejo) cont.seMovioDistinto.add(leg); else cont.sinPrevio.add(leg);
        continue;
      }
      conAumento.add(leg);
      const base = { legajo: leg, concepto: `${idc} ${p.nombreConcepto(idc)}`.trim(), vigencia: nuevo.desde, modificado: nuevo.modificado || '',
        valorAnterior: viejo ? centavos(viejo.valor) : null, valorNuevo: centavos(nuevo.valor), pct: pct === null ? null : pct * 100,
        pagoAntes: centavos(pagoAntes), pagoMes: centavos(pagoMes), estimada: null };
      if (pagado) { filas.push({ ...base, alerta: false, sugerencia: null, caso: '', obs: '' }); continue; }
      const conDiferencia = entradasDe(leg).filter(t => mesPago(t) > mes).flatMap(t => diferencias.filter(c => (t.cols.get(c) || 0) > CASI_CERO));
      const cuando = nuevo.modificado ? ` El valor se modificó por última vez el ${nuevo.modificado}${p.fechaPago(leg, mes) && nuevo.modificado > p.fechaPago(leg, mes) ? `, después de la paga del ${p.fechaPago(leg, mes)}` : ''}.` : '';
      const estimada = centavos(pagoMes * (pct || 0));
      if (mes === period) {
        filas.push({ ...base, estimada, alerta: true, sugerencia: 'real', caso: 'aumento del mes que no está en la paga',
          obs: `Aumento con vigencia ${nuevo.desde} y la paga del mes salió igual que la anterior.${cuando} La diferencia tiene que salir como retroactivo en la próxima liquidación.` });
      } else {
        filas.push({ ...base, estimada, alerta: true, sugerencia: conDiferencia.length ? 'explicado' : 'real', caso: 'aumento anterior sin la diferencia pagada',
          obs: `Aumento con vigencia ${nuevo.desde}: ${mesCorto(mes)} se liquidó igual que ${mesCorto(anterior)}${pagoHoy / pagoMes - 1 < NO_SE_MOVIO ? ' y en las pagas siguientes tampoco se ve' : ', la suba se ve recién después'}, y no hay un retroactivo de ese mes pagado hasta ${mesCorto(period)}.${cuando}`
            + (conDiferencia.length ? ` Cobró ${[...new Set(conDiferencia)].slice(0, 2).map(c => p.conceptosDeColumna(c).map(x => `${idNum(x.ID_CONCEPTO)} ${String(x.NOMBRE_LARGO ?? '').trim()}`)[0]).join(', ')}: puede ser la diferencia.` : '') });
      }
    }
  }
  filas.sort((a, b) => Number(b.alerta) - Number(a.alerta) || a.vigencia.localeCompare(b.vigencia) || String(a.legajo).localeCompare(String(b.legajo), 'es', { numeric: true }));
  const notas = [...notasBase];
  const nota = `Valores cargados en la fase de alta con vigencia entre ${mesCorto(ventana.at(-1))} y ${mesCorto(period)}. El aumento cuenta como pagado si lo liquidado para el mes de la vigencia, con los retroactivos pagados hasta ${mesCorto(period)}, es el valor nuevo o subió al menos la mitad del aumento. No controla que el importe del retroactivo esté bien.`;
  notas.push(nota);
  if (cont.sinHaber.size) notas.push(`Conceptos cargados que no llevan a ningún haber (indicadores, cantidades), no se miran: ${[...cont.sinHaber].sort((a, b) => Number(a[0]) - Number(b[0])).map(([id, n]) => `${id} ${p.nombreConcepto(id)}`.trim() + ` (${n})`).join(', ')}.`);
  if (cont.seMovioDistinto.size) notas.push(`Para mirar a mano: ${plural(cont.seMovioDistinto.size, 'legajo tiene', 'legajos tienen')} un aumento cargado y la paga de ese mes bajó o subió menos de la mitad (días, horas o ausencias); no se sabe si el aumento está pagado. ${nombrar(cont.seMovioDistinto)}.`);
  if (cont.sinPrevio.size) notas.push(`${plural(cont.sinPrevio.size, 'legajo tiene', 'legajos tienen')} un valor cargado sin el valor anterior en el paquete: no se sabe si es un aumento y no se ${cont.sinPrevio.size === 1 ? 'mira' : 'miran'}. ${nombrar(cont.sinPrevio)}.`);
  if (cont.sinPaga.size) notas.push(`${plural(cont.sinPaga.size, 'legajo tiene', 'legajos tienen')} un valor cargado de un concepto que no cobró en el mes de la vigencia o en el anterior: no hay contra qué comparar. ${nombrar(cont.sinPaga)}.`);
  if (cont.ilegibles) notas.push(`${plural(cont.ilegibles, 'fila', 'filas')} de val_fase_alta con la fecha o el valor ilegible quedaron afuera (no se toman como cero).`);
  const base = { controlId: 'm4p_aumento_sin_retro', period, filas, notas, parametrosCliente: [] };
  if (!conAumento.size && !cont.seMovioDistinto.size) return { ...base, conteos: { evaluados: 0, alertas: 0 },
    sinMovimientos: p.hayFormulas && !cont.sinPrevio.size && !cont.sinPaga.size && !cont.ilegibles,
    sinDato: cont.sinPrevio.size || cont.sinPaga.size
    ? `hay valores cargados con vigencia entre ${mesCorto(ventana.at(-1))} y ${mesCorto(period)}, pero ninguno se pudo comparar: el paquete no trae el valor anterior o no hay paga (el detalle está en las notas).`
    : `no hay aumentos cargados en la fase de alta con vigencia entre ${mesCorto(ventana.at(-1))} y ${mesCorto(period)}.` };
  const marcadas = filas.filter(f => f.alerta);
  return {
    ...base, legajosAlerta: legajosDeFilas(filas),
    fichas: [{ label: 'Diferencia estimada', value: pesos(marcadas.reduce((s, f) => s + (f.estimada || 0), 0)), sub: 'lo pagado del mes por el % del aumento; bruto y de un solo mes' }],
    conteos: { evaluados: conAumento.size, alertas: new Set(marcadas.map(f => f.legajo)).size },
  };
}

// ── Columnas de la planilla y del CSV ────────────────────────────────────────

const escHtml = (str) => String(str ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const texto = (key, label, band, extra = {}) => ({ key, label, band, cell: f => escHtml(f[key] || '—'), csv: f => f[key] || '', ...extra });
const importe = (key, label, band, extra = {}) => ({ key, label, band, num: true, cell: f => escHtml(fmtNum(f[key])), csv: f => (f[key] === null || f[key] === undefined ? '' : fmtNum(f[key])), ...extra });

export const COLUMNAS_HABERES = {
  m4p_sac: ({ legajo, obs, sug }) => [legajo,
    texto('semestre', 'Semestre', 'Recalculado'),
    { key: 'mejorMes', label: 'Mejor mes', band: 'Recalculado', cell: f => escHtml(f.mejorMes ? mesCorto(f.mejorMes) : '—'), csv: f => (f.mejorMes ? mesCorto(f.mejorMes) : '') },
    importe('mejorRemun', 'Mejor remuneración', 'Recalculado', { total: false }),
    { key: 'dias', label: 'Días', band: 'Recalculado', num: true, total: false, cell: f => escHtml(cant(f.dias)), csv: f => cant(f.dias) },
    importe('esperado', 'SAC recalculado', 'Recalculado', { close: true }),
    importe('delMes', 'Pagado en el mes', 'Liquidado'),
    importe('pagado', 'Pagado del semestre', 'Liquidado', { sub: 'hasta el mes controlado' }),
    importe('dif', 'Diferencia', 'Liquidado', { sub: 'pagado − recalculado', close: true }),
    obs, sug],
  m4p_concepto_falta: ({ legajo, obs, sug }) => [legajo,
    texto('concepto', 'Concepto que falta', 'Lo que cobraba'),
    importe('ultimo', 'Último importe', 'Lo que cobraba', { sub: 'mes anterior' }),
    texto('faltaA', 'Le falta a', 'Lo que cobraba', { sub: 'de los que lo cobraban siempre', close: true }),
    obs, sug],
  m4p_aumento_sin_retro: ({ legajo, obs, sug }) => [legajo,
    texto('concepto', 'Concepto', 'Valor cargado'),
    texto('vigencia', 'Vigencia', 'Valor cargado'),
    texto('modificado', 'Última modificación', 'Valor cargado'),
    importe('valorAnterior', 'Valor anterior', 'Valor cargado', { total: false }),
    importe('valorNuevo', 'Valor nuevo', 'Valor cargado', { total: false }),
    { key: 'pct', label: 'Aumento', band: 'Valor cargado', close: true, num: true, total: false,
      cell: f => escHtml(f.pct === null ? '—' : `${cant(f.pct)} %`), csv: f => (f.pct === null ? '' : `${cant(f.pct)} %`) },
    importe('pagoAntes', 'Liquidado el mes previo', 'Liquidado', { sub: 'a la vigencia' }),
    importe('pagoMes', 'Liquidado en el mes de vigencia', 'Liquidado', { sub: 'con sus retroactivos' }),
    importe('estimada', 'Diferencia estimada', 'Liquidado', { sub: 'bruta, de un mes', close: true }),
    obs, sug],
};
