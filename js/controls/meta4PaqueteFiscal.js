// meta4PaqueteFiscal.js — Controles 03, 13, 14 y 19 del paquete de Meta4
//
// La lógica viene de `correr_controles_v3.py` (el script general de controles
// ADP, carpeta de Migraciones, fuera de este repo): las funciones c03_sac,
// c13_siradig, c14_familia y c19_parametros, reescritas en JS. El paquete lo
// arma `armarPaquete` (meta4Paquete.js) y acá se le hacen las preguntas. Ver
// specs/importador-paquete-meta4.md §13.
//
//   03 Aportes sobre SAC        (m4p_aportes_sac)
//   13 SIRADIG deducciones      (m4p_siradig)
//   14 Cargas de familia        (m4p_cargas_familia)
//   19 Parámetros con vigencia  (m4p_parametros_vigencia)
//
// Ninguno de los cuatro usa parámetros del cliente: en el script tampoco.
//
// Reglas que valen acá y no son las de siempre:
//   · El 03 SUMA por legajo todos los pagos del mes (la regla general).
//   · El 13 y el 14 NO suman: las deducciones de Ganancias vienen acumuladas del
//     año y se repiten en cada pago, así que se toma el ÚLTIMO pago del mes que
//     tiene esas columnas. Sumar dos pagos daría el doble.
//   · El 19 no cuenta legajos: su unidad es el parámetro (sociedad + concepto).
//     Avisa sin frenar: su semáforo nunca pasa de amarillo.
//   · Los topes de lo computado no se recalculan en el 13.
//   · El 14 sólo sabe cónyuge (C), hijo (H) e hijo incapacitado (HI, al doble).
//
// Este módulo no importa meta4Paquete.js a propósito: meta4Paquete.js importa de
// acá `NECESIDADES_FISCAL`, y así no hay vuelta entre los dos.

import { fechaPaquete, numPaquete } from '../parsers/meta4PaqueteParser.js';
import { resumenStats } from './resumenStats.js';
import { renderResumenDetalle, renderVerdict, renderTiles, renderIssues, renderChecks } from '../ui/resultBlocks.js';
import { renderPlanillaPanel } from '../ui/planillaPanel.js';
import { renderExportMenu } from '../ui/exportMenu.js';
import { downloadCsv, copyRowsToClipboard } from '../utils/exportData.js';
import { formatAmount as fmtNum } from '../utils/currency.js';

// ── Criterios (a la vista, para cambiarlos en un solo lugar) ─────────────────

/** Un peso: tolerancia de la base y de los aportes del SAC (TOLERANCIA_APORTES del script). */
const TOL_PESO = 1;
/** Un centavo: dos importes que tienen que ser iguales (TOLERANCIA_IGUAL del script). */
const TOL_IGUAL = 0.01;
/** Ruido del float: lo que el script hace exacto en Decimal, acá se compara con este margen. */
const EPS = 1e-7;

/** Alícuotas de aportes personales: son de la ley (24.241 art. 11, 19.032 y 23.660). */
const ALICUOTAS = { jub: 0.11, ley: 0.03, os: 0.03 };

/**
 * Conceptos del producto Meta4 que usan estos controles. Son semilla, no
 * identidad (D-035): la COLUMNA donde graba cada uno se lee del catálogo de
 * conceptos del paquete. Si la base no tiene el concepto o no graba en el
 * acumulado, el control que lo usa no corre y lo dice.
 */
export const ANCLAS_FISCAL = {
  sac:        { ids: ['5845'], label: 'SAC pagado' },
  sac_impo:   { ids: ['5820'], label: 'SAC imponible' },
  dias_sac_1: { ids: ['3614'], label: 'Días del primer semestre' },
  dias_sac_2: { ids: ['3624'], label: 'Días del segundo semestre' },
  jub_sac:    { ids: ['4992'], label: 'Jubilación sobre SAC' },
  ley_sac:    { ids: ['4993'], label: 'Ley 19.032 sobre SAC' },
  os_sac:     { ids: ['4994'], label: 'Obra social sobre SAC' },
  jub:        { ids: ['6005'], label: 'Jubilación total (mes + SAC)' },
  ded_cony:   { ids: ['5055', '5054'], label: 'Deducción por cónyuge computada' },
  ded_hijos:  { ids: ['5057', '5056'], label: 'Deducción por hijos computada' },
};

/** Parámetros por sociedad: número de concepto y la palabra que tiene que estar en su nombre. */
const PARAM_SOCIEDAD = {
  tope:          { id: '606', palabra: 'tope' },
  valor_conyuge: { id: '655', palabra: 'conyuge' },
  valor_hijo:    { id: '657', palabra: 'hijo' },
};

/** 03: en una liquidación final, unidades de egreso (fracción del semestre) y días de egreso, por semestre. */
const UNID_EGRESO = { 1: '3811', 2: '3821' };
const DIAS_EGRESO = { 1: '3814', 2: '3824' };

/** 13: columnas de una presentación SIRADIG que no son importes declarados. */
const SIRADIG_META = new Set(['CUIL', 'ID_EMPLEADO', 'ID_SOCIEDAD_EMPLEADO', 'ANIO', 'FEC_PROCESO', 'FEC_ULT_PRES',
  'ID_SOCIEDAD', 'ID_EMPRESA', 'FEC_ULT_ACTUALIZA', 'SECUENCIA']);
/** 13: seguros que SIRADIG repite con el mismo importe en vida, mixto y retiro: se cuenta una vez. */
const SIRADIG_SEGUROS = ['SEGVIDA', 'SEGMIX', 'SEGRETPRIV'];
/** 13: honorarios médicos, se deduce hasta el 40 % de lo facturado (Ley 20.628 t.o. 2019, art. 85 inc. h). */
const HONOR_DEDUCIBLE = 0.40;
/** 13: partes del nombre de las columnas propias de servicio doméstico y de honorarios médicos. */
const COLS_DOMESTICO = ['SERV_DOM'];
const COLS_HONORARIOS = ['HONOR_MED', 'HON_MED'];
/** 13: "I.G. Ganancia no impon." acumulada: tope del servicio doméstico (Ley 26.063, art. 16). */
const CONCEPTO_GNI = '5040';

/** 19: vigencia sin fecha de fin. */
const FIN_ABIERTO = '2099-12-31';

// ── Utilidades ───────────────────────────────────────────────────────────────

/** 'AAAA-MM' corrido k meses (k puede ser negativo). */
function mesMas(period, k) {
  const [a, m] = period.split('-').map(Number);
  const t = a * 12 + (m - 1) + k;
  return `${String(Math.floor(t / 12)).padStart(4, '0')}-${String((t % 12) + 1).padStart(2, '0')}`;
}
const primerDia = (period) => `${period}-01`;
function ultimoDia(period) {
  const [a, m] = period.split('-').map(Number);
  return `${period}-${String(new Date(Date.UTC(a, m, 0)).getUTCDate()).padStart(2, '0')}`;
}
/** 'AAAA-MM-DD' + días (puede ser negativo). */
function diaMas(iso, k) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + k);
  return d.toISOString().slice(0, 10);
}
/** Días entre dos fechas (hasta − desde). */
const diasEntre = (desde, hasta) => Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86400000);
const entre = (iso, desde, hasta) => !!iso && iso >= desde && iso <= hasta;

/** Importe al centavo, mitad para arriba como redondea Meta4 (igual que en meta4Paquete.js). */
const centavos = (v) => {
  const s = v < 0 ? -1 : 1;
  return (s * Math.round(Number((Math.abs(v) * 100).toPrecision(12)))) / 100 || 0;
};
const pesos = (v) => (v === null || v === undefined ? '—' : fmtNum(centavos(v)));
const igual = (a, b, tol = TOL_IGUAL) => Math.abs(a - b) <= tol + EPS;
const noCero = (v) => Math.abs(v || 0) > EPS;

function norm(txt) {
  return String(txt ?? '').toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[.\s]+/g, ' ').trim();
}
const idNum = (v) => String(v ?? '').trim().replace(/\.0+$/, '');
const txt = (v) => String(v ?? '').trim();
const plural = (n, uno, muchos) => `${n} ${n === 1 ? uno : muchos}`;

// ── Lo que estos controles le preguntan al paquete ───────────────────────────

/** Columna del acumulado de un concepto ancla (la primera que exista), o null. */
function colAncla(p, ancla) {
  for (const id of ANCLAS_FISCAL[ancla].ids) {
    const col = p.colConcepto(id);
    if (col) return col;
  }
  return null;
}
/** Todas las columnas de un ancla que existan (las deducciones tienen dos conceptos). */
const colsAncla = (p, ancla) => ANCLAS_FISCAL[ancla].ids.map(id => p.colConcepto(id)).filter(Boolean);
/** Por qué no se encontró la columna de un ancla, en castellano. */
function faltaAncla(p, ancla) {
  const { ids, label } = ANCLAS_FISCAL[ancla];
  return p.faltaConcepto(ids.join('/'), label, ids.map(id => p.conceptos.get(id)).find(Boolean));
}

/**
 * Los pagos del acumulado juntados por legajo, fecha de pago e imputación (el
 * paquete los guarda además por tipo de pago). Es la clave con la que el script
 * trabaja: `T[(legajo, pago, imputación)]`. Se arma una vez por paquete.
 */
const cachePagos = new WeakMap();
function pagosDe(p) {
  if (cachePagos.has(p)) return cachePagos.get(p);
  const porClave = new Map();
  const porLegMes = new Map();
  for (const t of p.todasLasEntradas()) {
    const k = `${t.leg}|${t.pago}|${t.imput ?? ''}`;
    let e = porClave.get(k);
    if (!e) {
      e = { leg: t.leg, pago: t.pago, imput: t.imput ?? '', cols: new Map() };
      porClave.set(k, e);
      const km = `${t.leg}|${t.pago.slice(0, 7)}`;
      if (!porLegMes.has(km)) porLegMes.set(km, []);
      porLegMes.get(km).push(e);
    }
    for (const [c, v] of t.cols) e.cols.set(c, (e.cols.get(c) || 0) + v);
  }
  const out = { porClave, porLegMes };
  cachePagos.set(p, out);
  return out;
}

/**
 * El pago del mes contra el que se compara (13 y 14): el último, por fecha de
 * pago e imputación, que tiene algún valor en esas columnas. Se prefieren los
 * imputados al mes controlado. NO se suman los pagos: son acumulados del año.
 */
function pagoReferencia(p, period, leg, columnas) {
  const claves = pagosDe(p).porLegMes.get(`${leg}|${period}`) || [];
  if (!claves.length) return null;
  const imputados = claves.filter(k => k.imput.slice(0, 7) === period);
  const delMes = imputados.length ? imputados : claves;
  const conValor = delMes.filter(k => columnas.some(c => noCero(k.cols.get(c))));
  return (conValor.length ? conValor : delMes)
    .reduce((m, k) => (k.pago > m.pago || (k.pago === m.pago && k.imput > m.imput) ? k : m));
}

/** ¿La tabla vino y con sus columnas obligatorias? (las opcionales de cada control). */
const usable = (mapping, tabla) => Array.isArray(mapping.paquete.tablas[tabla])
  && !mapping.carga?.faltantesPorTabla?.[tabla]?.length;

/**
 * Una columna de fecha del acumulado (`rl_fechas`) por pago: Map
 * 'legajo|pago|imputación' → fecha. Sin la tabla, vacío.
 */
function fechasPorPago(mapping, columna) {
  const out = new Map();
  if (!usable(mapping, 'rl_fechas')) return out;
  const p = mapping.paquete;
  for (const r of p.tablas.rl_fechas) {
    if (txt(r.columna).toUpperCase() !== columna) continue;
    const f = fechaPaquete(r.valor), pago = fechaPaquete(r.fec_pago);
    if (!f || !pago) continue;
    out.set(`${p.keyFn(r.legajo)}|${pago}|${fechaPaquete(r.fec_imputacion) ?? ''}`, f);
  }
  return out;
}

/**
 * Valor de un parámetro por sociedad vigente entre dos días (`param_en` del
 * script con un solo día, `param_en_mes` con el mes entero). Devuelve
 * { valor, nota }: valor null si no hay, si hay dos distintos, si el número es
 * otro concepto o si el valor vigente viene vacío (un vacío no es cero).
 */
function valorSociedad(p, { id, palabra }, soc, desde, hasta = desde) {
  const cuando = desde === hasta ? `vigente al ${desde}` : `en ${desde.slice(0, 7)}`;
  const filas = (p.tablas.val_sociedad || []).filter(r => idNum(r.ID_CONCEPTO) === id && txt(r.ID_SOCIEDAD) === txt(soc));
  if (filas.length && !norm(filas[0].NOMBRE_LARGO).includes(palabra)) {
    return { valor: null, nota: `el concepto ${id} de los parámetros por sociedad no es "${palabra}"` };
  }
  const vigentes = filas.filter(r => {
    const ini = fechaPaquete(r.FEC_INICIO), fin = fechaPaquete(r.FEC_FIN);
    return ini && ini <= hasta && (!fin || fin >= desde);
  });
  const ilegible = vigentes.find(r => numPaquete(r.VALOR) === null);
  if (ilegible) {
    return { valor: null, nota: `el concepto ${id} de los parámetros por sociedad (sociedad ${soc || 'sin dato'}) ${cuando} tiene el valor vacío o ilegible ("${txt(ilegible.VALOR)}")` };
  }
  const vig = new Set(vigentes.map(r => numPaquete(r.VALOR)));
  if (!vig.size) return { valor: null, nota: `sin valor del concepto ${id} en los parámetros por sociedad (sociedad ${soc || 'sin dato'}) ${cuando}` };
  if (vig.size > 1) return { valor: null, nota: `dos valores distintos del concepto ${id} ${cuando} (sociedad ${soc})` };
  return { valor: [...vig][0], nota: '' };
}

// ── Qué necesita cada control (lo lee la pantalla para "qué puedo correr") ───

const SIN_ANTERIOR = 'a quien le importaron el SIRADIG después del pago sólo se lo compara si la presentación es anterior al pago: '
  + 'el paquete no trae la importación anterior';

/**
 * Lo mismo que `NECESIDADES` de meta4Paquete.js, para estos cuatro: tablas
 * obligatorias, meses de pagos y lo opcional (qué no mira sin cada cosa). Las
 * anclas se resuelven adentro de cada control: un cliente sin SAC en el mes es
 * "no aplica", no "no corre". `sociedad`: por qué el control necesita la
 * sociedad de cada legajo.
 */
export const NECESIDADES_FISCAL = {
  m4p_aportes_sac: {
    tablas: ['acumulado_largo', 'conceptos', 'val_sociedad'], meses: 1, anclas: [],
    sociedad: 'el tope de aportes es por sociedad',
    opcionales: [
      { tabla: 'fases_alta', falta: p => !p.tablas.fases_alta,
        sinElla: 'en una liquidación final sin días de SAC cargados no calcula los días desde la fecha de baja' },
      { tabla: 'formulas_vigentes', falta: p => !p.colConcepto('5845') && !p.hayFormulas,
        sinElla: 'no reconoce el SAC pagado por conceptos propios del cliente (sale de la fórmula del SAC imponible)' },
    ],
    pide: [], archivos: [],
  },
  m4p_siradig: {
    tablas: ['acumulado_largo', 'siradig_deducciones'], meses: 1, anclas: [],
    opcionales: [
      { tabla: 'siradig_anterior', sinElla: SIN_ANTERIOR },
      { tabla: 'conceptos', falta: p => !p.tablas.conceptos,
        sinElla: 'no reconoce el servicio doméstico topeado por la ganancia no imponible' },
    ],
    pide: [], archivos: [],
  },
  m4p_cargas_familia: {
    tablas: ['acumulado_largo', 'conceptos', 'val_sociedad', 'siradig_familiares'], meses: 1, anclas: [],
    sociedad: 'el valor de la deducción por cónyuge y por hijo es por sociedad',
    opcionales: [
      { tabla: 'rl_fechas',
        sinElla: 'cuenta los meses hasta el mes del pago y no hasta el de la fecha de pago de Ganancias, y reconoce una liquidación final sólo por la baja del mes' },
      { tabla: 'siradig_familiares_anterior', sinElla: SIN_ANTERIOR },
      { tabla: 'fases_alta', falta: p => !p.tablas.fases_alta,
        sinElla: 'reconoce una liquidación final sólo por la fecha de baja cargada en el pago' },
    ],
    pide: [], archivos: [],
  },
  m4p_parametros_vigencia: {
    tablas: ['acumulado_largo', 'val_sociedad'], meses: 1, anclas: [],
    sociedad: 'los parámetros con vigencia son por sociedad',
    opcionales: [
      { tabla: 'formulas_vigentes', falta: p => !p.tablas.formulas_vigentes,
        sinElla: 'controla todos los parámetros, también los que ninguna fórmula usa' },
      { tabla: 'conceptos', falta: p => !p.tablas.conceptos,
        sinElla: 'pide valor en todas las pagas, sin distinguir las que calculan aportes' },
      { tabla: 'val_empresa', falta: (p, carga) => !p.tablas.val_empresa || !!carga?.faltantesPorTabla?.val_empresa?.length || valEmpresaSinSociedad(p),
        sinElla: 'mira sólo los parámetros por sociedad, no lo cargado por empresa' },
      { tabla: 'hist_empresas', falta: p => !p.tablas.hist_empresas,
        sinElla: 'no sabe de qué empresa son los legajos: no mira lo cargado por empresa' },
      { tabla: 'rl_fechas',
        sinElla: 'no pide valor en la fecha de pago de Ganancias de cada paga' },
    ],
    pide: [], archivos: [],
  },
};

/** 19: `val_empresa` trae filas pero no dice de qué sociedad son (el portero todavía no baja esa columna). */
const valEmpresaSinSociedad = (p) => (p.tablas.val_empresa || []).length > 0 && !(p.tablas.val_empresa || []).some(r => 'ID_SOCIEDAD' in r);

/**
 * Lo que frena a un control: la misma cuenta que hace `evaluarNecesidades` con
 * la entrada de NECESIDADES_FISCAL (tablas, columnas, pagos del mes, sociedad).
 * La pantalla ya no ofrece correr un control que no puede; esto es para que
 * tampoco corra por otro camino (el corredor local, un test).
 */
function motivosDe(controlId, { carga, paquete, period }) {
  const nec = NECESIDADES_FISCAL[controlId];
  const out = [];
  for (const t of nec.tablas) {
    if (!carga?.tablas?.[t]) out.push(`falta la tabla ${t}`);
    else if (carga.faltantesPorTabla?.[t]?.length) out.push(`a la tabla ${t} le faltan las columnas ${carga.faltantesPorTabla[t].join(', ')}`);
  }
  if (out.length) return out;
  if (!paquete.tieneMes(period)) return [`el acumulado no trae pagos de ${period}`];
  const liq = paquete.liquidados(period);
  if (nec.sociedad && liq.length && !liq.some(l => paquete.sociedad.get(l))) {
    out.push(`el acumulado no trae la sociedad de cada legajo (columna sociedad): ${nec.sociedad}`);
  }
  return out;
}

/** Lo que el control no miró porque faltó algo opcional: la misma lista que la pantalla muestra antes de correr. */
function sinMirarDe(controlId, { carga, paquete }) {
  const out = [];
  for (const o of NECESIDADES_FISCAL[controlId].opcionales) {
    const falta = o.falta ? o.falta(paquete, carga) : !carga?.tablas?.[o.tabla] || !!carga.faltantesPorTabla?.[o.tabla]?.length;
    if (falta && !out.includes(o.sinElla)) out.push(o.sinElla);
  }
  return out;
}

function sinPaquete(mapping) {
  return !mapping?.paquete || !mapping?.period
    ? { error: 'No llegó el paquete de Meta4 o el período: este control se corre desde la pantalla "Paquete Meta4".' }
    : null;
}
const noCorrio = (period, motivos) => ({ error: `No corrió: ${motivos.join('; ')}.`, period });

function contexto(p) {
  const notas = [];
  if (p.empresasSel.length) notas.push(`Solo la empresa ${p.empresasSel.join(', ')} (a la fecha de cada pago).`);
  if (p.ilegibles) notas.push(`${p.ilegibles} filas del acumulado con fecha o importe ilegible quedaron afuera.`);
  return notas;
}

// ── 03 Aportes sobre SAC ─────────────────────────────────────────────────────

/**
 * Columnas del SAC pagado y de dónde salen (`_c03_cols_sac`). Si existe el
 * 5845 (Tot. SAC) con columna, es ese. Si no, son los conceptos de SAC que suma
 * la fórmula del SAC imponible (5820): importes, no días, unidades, topes ni
 * porcentajes (se mira el nombre y también la columna).
 */
function colsSac(p) {
  const col = colAncla(p, 'sac');
  if (col) return { cols: [col], texto: `columna ${col} (concepto 5845)` };
  const impo = ANCLAS_FISCAL.sac_impo.ids[0];
  const out = new Set();
  for (const ref of p.referencias(impo)) {
    if (ref === impo) continue;
    const c = p.conceptos.get(ref);
    const colr = p.colConcepto(ref);
    if (!c || !colr) continue;
    const n = norm(c.NOMBRE_LARGO);
    if (/\bs ?a ?c\b|aguinald|paga extra/.test(n) && !/dia|unidad|imponib|tope|porc|%/.test(n) && !/DIAS|UNID|^U_|PORC|TOPE/.test(colr)) out.add(colr);
  }
  const cols = [...out].sort();
  return cols.length
    ? { cols, texto: `columnas ${cols.join('+')} (conceptos de SAC que suma la fórmula del SAC imponible, concepto ${impo}; la base no tiene el 5845)` }
    : { cols: [], texto: '' };
}

/**
 * Días del semestre para el tope del SAC (`_c03_dias`). En orden, para el
 * semestre del mes y después para el otro (SAC pagado fuera de fecha):
 *   1. la columna de días del semestre (3614/3624);
 *   2. en una liquidación final, las unidades de egreso (3811/3821) × 180;
 *   3. los días de egreso (3814/3824, DIAS_SAC_EGR_1/_2).
 * Si no hay ninguna, los días desde el inicio del semestre (o el alta) hasta la
 * baja del mes, con un máximo de 180.
 */
function diasSac(p, leg, period) {
  const [a, m] = period.split('-').map(Number);
  const sem = m <= 6 ? 1 : 2;
  for (const [s, otro] of [[sem, ''], [sem === 1 ? 2 : 1, ' del otro semestre']]) {
    let unid = p.colConcepto(UNID_EGRESO[s]);
    if (unid) {
      const n = norm(p.conceptos.get(UNID_EGRESO[s])?.NOMBRE_LARGO);
      if (!(n.includes('egreso') && n.includes('unidad'))) unid = null;
    }
    const diasEgr = p.colConcepto(DIAS_EGRESO[s]) || (p.colsRl.has(`DIAS_SAC_EGR_${s}`) ? `DIAS_SAC_EGR_${s}` : null);
    const fuentes = [
      [colAncla(p, `dias_sac_${s}`), 1, c => `columna ${c}`, 'columna del semestre'],
      [unid, 180, c => `unidades de egreso ${c} x 180`, 'unidades de egreso'],
      [diasEgr, 1, c => `días de egreso ${c}`, 'días de egreso'],
    ];
    for (const [col, factor, texto, tipo] of fuentes) {
      if (!col || !p.colsRl.has(col)) continue;
      let v = Math.round(p.suma(leg, period, [col]) * factor * 1e4) / 1e4;
      // las unidades vienen con 4 decimales; un semestre tiene como máximo 180 días
      if (factor !== 1) v = Math.min(Math.round(v), 180);
      if (v > 0) return { dias: v, fuente: texto(col) + otro, tipo: tipo + otro };
    }
  }
  const semIni = `${a}-${sem === 1 ? '01' : '07'}-01`;
  for (const f of p.fases.get(leg) || []) {
    if (!entre(f.baja, primerDia(period), ultimoDia(period))) continue;
    const ini = f.alta && f.alta > semIni ? f.alta : semIni;
    if (f.baja >= ini) return { dias: Math.min(diasEntre(ini, f.baja) + 1, 180), fuente: `días desde ${ini} hasta la baja del ${f.baja}`, tipo: 'fecha de baja' };
  }
  return { dias: 0, fuente: '', tipo: '' };
}

/**
 * 03 de la v3. Para cada legajo con SAC pagado en el mes: base esperada = el
 * menor entre el SAC pagado y tope × días del semestre / 360. Si la base tiene
 * el SAC imponible (5820), se compara contra él (los aportes del SAC ya se
 * controlan en el 02, dentro del total de cada aporte). Si no, se comparan los
 * aportes de las columnas de SAC (4992 a 4994). Tolerancia de 1 peso.
 */
function runM4pAportesSacCalculo(_primaryRows, _tabRows, mapping) {
  const e = sinPaquete(mapping); if (e) return e;
  const { paquete: p, period } = mapping;
  const motivos = motivosDe('m4p_aportes_sac', mapping);
  if (motivos.length) return noCorrio(period, motivos);

  const { cols: cSac, texto: txtSac } = colsSac(p);
  if (!cSac.length) {
    return noCorrio(period, [`${faltaAncla(p, 'sac')}; tampoco hay conceptos de SAC en la fórmula del SAC imponible (5820)`
      + (p.hayFormulas ? '' : ' (el paquete no trae las fórmulas vigentes)')]);
  }
  const base = { controlId: 'm4p_aportes_sac', period, parametrosCliente: [] };
  const legs = p.liquidados(period).filter(l => centavos(p.suma(l, period, cSac)) > 0);
  if (!legs.length) {
    return { ...base, filas: [], notas: contexto(p), conteos: { evaluados: 0, alertas: 0 },
      sinDato: `no hay SAC pagado en el mes (${txtSac} en cero para todos).` };
  }
  const m = Number(period.slice(5));
  const claveDias = m <= 6 ? 'dias_sac_1' : 'dias_sac_2';
  const colImpo = colAncla(p, 'sac_impo');
  const faltan = (colImpo ? [claveDias] : ['jub_sac', 'ley_sac', 'os_sac', claveDias]).filter(k => !colAncla(p, k));
  if (faltan.length) return noCorrio(period, faltan.map(k => faltaAncla(p, k)));

  const filas = [];
  const porFuente = new Map();
  for (const l of legs) {
    const soc = p.sociedad.get(l);
    const { valor: tope, nota } = valorSociedad(p, PARAM_SOCIEDAD.tope, soc, p.fechaPago(l, period));
    if (tope === null) return noCorrio(period, [`tope de aportes: ${nota}`]);
    const sac = centavos(p.suma(l, period, cSac));
    // v3: en una liquidación final los días van en la columna de egreso (o salen de la fecha de baja)
    const { dias, fuente, tipo } = diasSac(p, l, period);
    const fila = { legajo: l, sac, dias: dias || null, fuente, tope, baseEsp: null, baseM4: null, dif: null, alerta: false, sugerencia: null, obs: '' };
    filas.push(fila);
    if (dias <= 0) {
      Object.assign(fila, { alerta: true,
        obs: `SAC ${pesos(sac)} sin días del semestre: vacías la columna ${colAncla(p, claveDias)}, las de días de egreso y no hay baja en el mes.` });
      continue;
    }
    porFuente.set(tipo, (porFuente.get(tipo) || 0) + 1);
    const baseEsp = Math.min(sac, centavos(tope * dias / 360));
    fila.baseEsp = baseEsp;
    if (colImpo) {
      const impo = centavos(p.suma(l, period, [colImpo]));
      fila.baseM4 = impo;
      fila.dif = centavos(impo - baseEsp);
      if (Math.abs(fila.dif) > TOL_PESO + EPS) {
        Object.assign(fila, { alerta: true, sugerencia: 'real',
          obs: `SAC ${pesos(sac)}, ${dias} días (${fuente}), tope ${pesos(tope)}: base del SAC esperada ${pesos(baseEsp)} y Meta4 tomó ${pesos(impo)} (columna ${colImpo}).` });
      }
      continue;
    }
    const real = {}, esp = {}, dif = {};
    for (const k of Object.keys(ALICUOTAS)) {
      real[k] = centavos(p.suma(l, period, [colAncla(p, `${k}_sac`)]));
      esp[k] = centavos(baseEsp * ALICUOTAS[k]);
      dif[k] = centavos(real[k] - esp[k]);
    }
    fila.dif = centavos(dif.jub + dif.ley + dif.os);
    if (Object.values(dif).some(x => Math.abs(x) > TOL_PESO + EPS)) {
      Object.assign(fila, { alerta: true, sugerencia: 'real',
        obs: `SAC ${pesos(sac)}, ${dias} días (${fuente}), tope ${pesos(tope)}, base esperada ${pesos(baseEsp)}. Aportes SAC liquidados `
          + `${pesos(real.jub)} / ${pesos(real.ley)} / ${pesos(real.os)}; esperados ${pesos(esp.jub)} / ${pesos(esp.ley)} / ${pesos(esp.os)}.` });
    }
  }
  const notas = contexto(p);
  notas.push(colImpo
    ? `SAC pagado: ${txtSac}. Base esperada = menor entre SAC pagado y tope × días del semestre / 360, contra ${colImpo} (concepto 5820). Los aportes sobre el SAC se controlan en el 02, dentro del total de cada aporte. Tolerancia de 1 peso.`
    : `SAC pagado: ${txtSac}. Base = menor entre SAC pagado y tope × días del semestre / 360; aportes de las columnas de SAC (4992 a 4994). Tolerancia de 1 peso.`);
  notas.push('Días del semestre: columna del semestre; en liquidaciones finales, unidades de egreso (3811/3821) × 180 como en la fórmula del SAC imponible, '
    + 'o los días de egreso (DIAS_SAC_EGR_1/_2); después lo mismo del otro semestre; si no hay nada, desde el inicio del semestre hasta la baja (máximo 180). '
    + `Legajos por fuente: ${[...porFuente].sort().map(([k, n]) => `${k} ${n}`).join(', ') || 'ninguno'}.`);
  return { ...base, filas, notas, conBaseMeta4: !!colImpo,
    conteos: { evaluados: legs.length, alertas: filas.filter(f => f.alerta).length } };
}

// ── 13 SIRADIG deducciones ───────────────────────────────────────────────────

/**
 * Agrupa una tabla de SIRADIG por legajo y se queda con la importación más
 * nueva (FEC_PROCESO) de cada uno (`_c13_por_legajo`). Si la tabla trae ANIO,
 * sólo el año controlado. Devuelve Map legajo → filas.
 */
function siradigPorLegajo(filas, legs, anio, keyFn) {
  const otroAnio = (r) => !!txt(r.ANIO) && txt(r.ANIO).split('.')[0] !== String(anio);
  const proc = (r) => txt(r.FEC_PROCESO);
  const ultimo = new Map();
  for (const r of filas || []) {
    const l = keyFn(r.ID_EMPLEADO);
    if (!legs.has(l) || otroAnio(r)) continue;
    if (!ultimo.has(l) || proc(r) > ultimo.get(l)) ultimo.set(l, proc(r));
  }
  const out = new Map();
  for (const r of filas || []) {
    const l = keyFn(r.ID_EMPLEADO);
    if (!ultimo.has(l) || proc(r) !== ultimo.get(l) || otroAnio(r)) continue;
    if (!out.has(l)) out.set(l, []);
    out.get(l).push(r);
  }
  return out;
}

const fechaMax = (filas, col) => (filas || []).map(r => fechaPaquete(r[col])).filter(Boolean).sort().pop() || null;

/**
 * Contra qué importación del SIRADIG se compara un pago (`_c13_contra_que`).
 *   · La vigente se procesó antes o el mismo día del pago: la vigente.
 *   · Se procesó después (una reimportación pisa la tabla y su fecha): la
 *     vigente sólo si la presentación del empleado es anterior al pago, y la
 *     anterior si se procesó antes del pago. Alcanza con que una cierre.
 *   · Lista vacía: ninguna importación conocida estaba procesada al pagar.
 */
function contraQue(vig, ant, pago) {
  if (!vig?.length) return [];
  const proc = fechaMax(vig, 'FEC_PROCESO');
  if (!proc || !pago || proc <= pago) return [['vigente', vig]];
  const out = [];
  const pres = fechaMax(vig, 'FEC_ULT_PRES');
  if (pres && pres <= pago) out.push(['vigente', vig]);
  const procAnt = ant?.length ? fechaMax(ant, 'FEC_PROCESO') : null;
  if (procAnt && procAnt <= pago) out.push(['anterior', ant]);
  return out;
}

function textoImportacion(nombre, filas) {
  const proc = filas.map(r => txt(r.FEC_PROCESO).slice(0, 10)).sort().pop() || '';
  return nombre === 'vigente'
    ? `la importación vigente (procesada el ${proc})`
    : `la importación anterior (procesada el ${proc})`;
}

/** El hallazgo de quien no tiene ninguna importación procesada antes del pago (13 y 14). */
function textoSinImportacion(filasVig, pago, hayAnterior) {
  const r0 = filasVig[0];
  return `La importación vigente del SIRADIG se procesó el ${txt(r0.FEC_PROCESO).slice(0, 10)} y la presentación es del ${txt(r0.FEC_ULT_PRES).slice(0, 10)}, `
    + `las dos después del pago del ${pago}, y no hay importación anterior procesada antes del pago`
    + `${hayAnterior ? '' : ' (el paquete no trae la importación anterior)'}: no se puede comparar.`;
}

/**
 * Compara una presentación SIRADIG (una fila) con las columnas del pago de
 * referencia (`_c13_diferencias`). Devuelve [{ texto, importe }].
 */
function diferenciasSiradig(fila, vals, colsDom, colsHon, colGni) {
  const v0 = (col) => vals.get(col) || 0;
  const declarado = new Map();
  for (const [k0, v] of Object.entries(fila)) {
    const k = String(k0).toUpperCase();
    if (SIRADIG_META.has(k) || k.startsWith('CANT_') || !/^-?\d+(\.\d+)?$/.test(txt(v))) continue;
    const n = Number(txt(v));
    if (noCero(n)) declarado.set(k, n);
  }
  const jur = new Map([...vals].filter(([col]) => col.startsWith('JUR_')));
  const usados = new Set();
  const out = [];
  // Seguros (vida, mixto y retiro): SIRADIG repite el mismo importe en varios
  // campos y Meta4 puede cargarlo en una o en varias columnas JUR_SEG_*. Se
  // comparan como grupo: cada importe distinto declarado tiene que estar en
  // alguna columna de seguros, y cada columna de seguros con valor tiene que
  // ser uno de los importes declarados.
  const colsSeg = [...jur.keys()].filter(c => c.startsWith('JUR_SEG')).sort();
  if (colsSeg.length && SIRADIG_SEGUROS.some(k => declarado.has(k))) {
    const distintos = [];
    for (const k of SIRADIG_SEGUROS) {
      if (!declarado.has(k)) continue;
      const v = declarado.get(k);
      declarado.delete(k);
      if (!distintos.some(([, x]) => igual(v, x))) distintos.push([k, v]);
    }
    for (const [k, v] of distintos) {
      if (!colsSeg.some(c => igual(jur.get(c), v))) {
        out.push({ texto: `Declarado en SIRADIG ${k} ${pesos(v)} y ninguna columna de seguros del pago (${colsSeg.join(', ')}) tiene ese importe.`, importe: v });
      }
    }
    for (const c of colsSeg) {
      if (noCero(jur.get(c)) && !distintos.some(([, v]) => igual(jur.get(c), v))) {
        out.push({ texto: `Columna ${c} ${pesos(jur.get(c))} cargada y no es ninguno de los seguros declarados en SIRADIG.`, importe: jur.get(c) });
      }
    }
    for (const c of colsSeg) usados.add(c);
  }
  // Servicio doméstico contra sus columnas propias (mismo importe). La columna
  // calculada (la que no es JUR_) puede venir con el tope de la ganancia no
  // imponible acumulada del pago.
  if (declarado.has('PERDOM') && colsDom.length) {
    const v = declarado.get('PERDOM');
    declarado.delete('PERDOM');
    const tope = colGni && noCero(vals.get(colGni)) ? vals.get(colGni) : null;
    const cierra = colsDom.some(c => igual(v0(c), v) || (tope !== null && !c.startsWith('JUR_') && igual(v0(c), Math.min(v, tope))));
    for (const c of colsDom) usados.add(c);      // son el mismo dato: no se vuelven a contar como sobrantes
    if (!cierra) {
      out.push({ texto: `Declarado en SIRADIG servicio doméstico (PERDOM) ${pesos(v)} y sus columnas propias del pago (${colsDom.map(c => `${c} ${pesos(v0(c))}`).join(', ')}) no tienen ese importe`
        + `${tope !== null && colsDom.some(c => !c.startsWith('JUR_')) ? ` ni el tope de la ganancia no imponible (${colGni} ${pesos(tope)})` : ''}.`, importe: v });
    }
  }
  // Honorarios médicos contra sus columnas propias: igual, o el SIRADIG es el
  // 40 % deducible de lo que guarda Meta4.
  if (declarado.has('HONOR') && colsHon.length) {
    const v = declarado.get('HONOR');
    declarado.delete('HONOR');
    const cierra = colsHon.some(c => igual(v0(c), v) || igual(centavos(v0(c) * HONOR_DEDUCIBLE), v));
    for (const c of colsHon) usados.add(c);
    if (!cierra) {
      out.push({ texto: `Declarado en SIRADIG honorarios médicos (HONOR) ${pesos(v)} y sus columnas propias del pago (${colsHon.map(c => `${c} ${pesos(v0(c))}`).join(', ')}) no tienen ese importe ni su relación del 40 % deducible.`, importe: v });
    }
  }
  // El resto: se busca una columna JUR_* del pago con el mismo importe.
  for (const [k, v] of declarado) {
    const libre = [...jur].find(([c, x]) => igual(x, v) && !usados.has(c));
    if (libre) usados.add(libre[0]);
    else out.push({ texto: `Declarado en SIRADIG ${k} ${pesos(v)} y no hay columna JUR_* del pago con ese importe.`, importe: v });
  }
  for (const c of [...jur.keys()].sort()) {
    if (noCero(jur.get(c)) && !usados.has(c)) {
      out.push({ texto: `Columna ${c} ${pesos(jur.get(c))} cargada y no figura en la presentación SIRADIG.`, importe: jur.get(c) });
    }
  }
  return out;
}

/**
 * 13 de la v3. Compara lo declarado en la última presentación SIRADIG del año
 * de cada legajo con las columnas de deducciones (JUR_*) del último pago del
 * mes que las tiene. Marca lo declarado que no está cargado y lo cargado que no
 * figura en la presentación. Los topes de lo computado no se recalculan.
 */
function runM4pSiradigCalculo(_primaryRows, _tabRows, mapping) {
  const e = sinPaquete(mapping); if (e) return e;
  const { paquete: p, period } = mapping;
  const motivos = motivosDe('m4p_siradig', mapping);
  if (motivos.length) return noCorrio(period, motivos);

  const colsJur = [...p.colsRl].filter(c => c.startsWith('JUR_')).sort();
  if (!colsJur.length) {
    return noCorrio(period, ['el acumulado largo de esta base no tiene columnas JUR_* (deducciones declaradas): no hay contra qué comparar el SIRADIG'
      + (p.colsRlDerivadas ? ' (el paquete no trae rl_columnas: pueden existir y haber venido todas en cero)' : '')]);
  }
  const anio = Number(period.slice(0, 4));
  const legs = p.liquidados(period);
  const setLegs = new Set(legs);
  const vig = siradigPorLegajo(p.tablas.siradig_deducciones, setLegs, anio, p.keyFn);
  const hayAnt = usable(mapping, 'siradig_anterior');
  const ant = hayAnt ? siradigPorLegajo(p.tablas.siradig_anterior, setLegs, anio, p.keyFn) : new Map();
  const base = { controlId: 'm4p_siradig', period, parametrosCliente: [] };
  if (!vig.size) {
    // Nadie presentó SIRADIG en el año: no hay nada que comparar (no es "bien").
    return { ...base, filas: [], notas: contexto(p), conteos: { evaluados: 0, alertas: 0 },
      sinDato: `ningún legajo liquidado tiene presentación SIRADIG ${anio} (${legs.length} liquidados en el mes).` };
  }
  const colsDom = [...p.colsRl].filter(c => COLS_DOMESTICO.some(x => c.includes(x))).sort();
  const colsHon = [...p.colsRl].filter(c => COLS_HONORARIOS.some(x => c.includes(x))).sort();
  const cGni = p.conceptos.get(CONCEPTO_GNI);
  const colGni = cGni && norm(cGni.NOMBRE_LARGO).includes('no impon') ? p.colConcepto(CONCEPTO_GNI) : null;
  const colsRef = [...new Set([...colsJur, ...colsDom, ...colsHon])].sort();

  const filas = [];
  const hallazgo = (legajo, caso, obs, importe = null, extra = {}) =>
    filas.push({ legajo, caso, importe: importe === null ? null : centavos(importe), alerta: true, sugerencia: null, obs, ...extra });
  let conPres = 0, contraAnterior = 0, sinImportacion = 0;
  for (const l of legs) {
    const k = pagoReferencia(p, period, l, colsRef);
    const vals = k ? k.cols : new Map();
    const pago = k ? k.pago : null;
    if (!vig.has(l)) {
      const jur = [...vals].filter(([c, v]) => c.startsWith('JUR_') && noCero(v)).sort();
      if (jur.length) {
        hallazgo(l, 'Deducciones sin presentación', `Tiene deducciones cargadas en el pago del ${pago} (${jur.map(([c, v]) => `${c} ${pesos(v)}`).join(', ')}) sin presentación SIRADIG del año.`, null, { pago });
      }
      continue;
    }
    conPres++;
    const opciones = contraQue(vig.get(l), ant.get(l) || [], pago);
    if (!opciones.length) {
      sinImportacion++;
      hallazgo(l, 'No se puede comparar', textoSinImportacion(vig.get(l), pago, hayAnt), null, { pago });
      continue;
    }
    const resultados = opciones.map(([nombre, fs]) => {
      // En la de deducciones hay una fila por presentación: se toma la de presentación más nueva.
      const fila = fs.reduce((m, r) => (txt(r.FEC_ULT_PRES) > txt(m.FEC_ULT_PRES) ? r : m));
      return { nombre, filas: fs, dif: diferenciasSiradig(fila, vals, colsDom, colsHon, colGni) };
    });
    const cierra = resultados.find(r => !r.dif.length);
    if (cierra) {
      if (cierra.nombre === 'anterior') contraAnterior++;
      continue;
    }
    const r0 = resultados[0];
    let extra = ` Comparado contra ${textoImportacion(r0.nombre, r0.filas)} y el pago del ${pago}.`;
    if (resultados.length > 1) extra += ` Tampoco cierra contra ${textoImportacion(resultados[1].nombre, resultados[1].filas)}.`;
    for (const d of r0.dif) {
      hallazgo(l, d.texto.startsWith('Columna') ? 'Cargado y no declarado' : 'Declarado y no cargado', d.texto + extra, d.importe, { pago });
    }
  }
  const notas = contexto(p);
  notas.push('Compara lo declarado en SIRADIG con el acumulado del último pago del mes que tiene deducciones (no la suma de los pagos: son acumulados del año). '
    + `Servicio doméstico contra ${colsDom.join('+') || '[no hay columna de servicio doméstico: va con el resto]'} (la columna calculada puede venir con el tope de la ganancia no imponible acumulada, Ley 26.063 art. 16); `
    + `honorarios médicos contra ${colsHon.join('+') || '[no hay columna de honorarios médicos: va con el resto]'}, igual o con la relación del 40 % deducible (Ley 20.628, art. 85 inc. h); `
    + 'el importe repetido en seguro de vida, mixto y retiro se cuenta una vez; el resto contra cualquier columna JUR_* con el mismo importe. '
    + 'Los topes de lo computado no se recalculan.');
  notas.push('Si la importación vigente se procesó después del pago, se compara contra ella cuando la presentación es anterior al pago y contra la importación anterior '
    + `cuando se procesó antes del pago; alcanza con que una cierre (${plural(contraAnterior, 'legajo cerró', 'legajos cerraron')} contra la anterior).`
    + (hayAnt ? '' : ' El paquete no trae la importación anterior (siradig_anterior): quien tiene la vigente procesada después del pago se compara sólo si la presentación es anterior al pago.'));
  notas.push(`${legs.length} legajos liquidados; ${conPres} con presentación SIRADIG ${anio}; ${sinImportacion} sin importación anterior al pago.`);
  const conAlerta = new Set(filas.map(f => f.legajo));
  // Evaluados: los que tienen presentación, más quien no la tiene y salió marcado
  // (deducciones cargadas sin presentación), para que lo marcado nunca supere a lo evaluado.
  const sinPresMarcados = [...conAlerta].filter(l => !vig.has(l)).length;
  return { ...base, filas, notas, conPresentacion: conPres, liquidados: legs.length, sinImportacion,
    conteos: { evaluados: conPres + sinPresMarcados, alertas: conAlerta.size } };
}

// ── 14 Cargas de familia ─────────────────────────────────────────────────────

/**
 * Deducción esperada de cónyuge (C) e hijos (H) para las filas de familiares de
 * una importación (`_c14_meses_y_valor`).
 *   · Meses: de MES_DESDE a MES_HASTA, cortado en el mes de la fecha de pago de
 *     Ganancias (`mesTope`); en una liquidación final, el año entero.
 *   · Valor mensual: el vigente de cada mes (655 cónyuge, 657 hijo). En una
 *     final, el vigente a la fecha de pago de Ganancias de la final.
 *   · Hijo incapacitado para el trabajo (HI): el doble (Ley 20.628, art. 30 inc. b).
 * Un mes o un porcentaje vacío no se toma como cero: no se puede calcular y se dice.
 */
function esperadoFamilia(p, filas, soc, anio, mesTope, final, fIg, esAnterior) {
  const esp = { C: 0, H: 0 };
  const n = { C: 0, H: 0 };
  let usadas = 0;
  for (const r of filas) {
    const par = txt(r.PARENTESCO).toUpperCase();
    if (!par && esAnterior) continue;      // la importación anterior trae filas sin parentesco: no son cargas de familia
    usadas++;
    if (!['C', 'H', 'HI'].includes(par)) return { esp, n, problema: `parentesco '${par}' sin regla en el control`, usadas };
    const destino = par === 'C' ? 'C' : 'H';
    const clave = par === 'C' ? 'valor_conyuge' : 'valor_hijo';
    const factor = par === 'HI' ? 2 : 1;
    n[destino]++;
    const porc = numPaquete(r.PORCENTAJE), desde = numPaquete(r.MES_DESDE);
    const hastaDecl = txt(r.MES_HASTA) === '' ? 12 : numPaquete(r.MES_HASTA);
    if (porc === null || desde === null || hastaDecl === null) {
      const cual = porc === null ? 'el porcentaje' : desde === null ? 'el mes desde' : 'el mes hasta';
      return { esp, n, problema: `un familiar declarado (${par}) tiene ${cual} vacío o ilegible`, usadas };
    }
    const hasta = Math.min(Math.trunc(hastaDecl), final ? 12 : mesTope);
    for (let mm = Math.trunc(desde); mm <= hasta; mm++) {
      if (mm < 1 || mm > 12) return { esp, n, problema: `un familiar declarado (${par}) tiene el mes ${mm}, que no es un mes del año`, usadas };
      const per = `${anio}-${String(mm).padStart(2, '0')}`;
      const { valor, nota } = final && fIg
        ? valorSociedad(p, PARAM_SOCIEDAD[clave], soc, fIg)
        : valorSociedad(p, PARAM_SOCIEDAD[clave], soc, primerDia(per), ultimoDia(per));
      if (valor === null) return { esp, n, problema: nota, usadas };
      esp[destino] += valor * (porc / 100) * factor;
    }
  }
  return { esp, n, problema: null, usadas };
}

/**
 * 14 de la v3. Para cada legajo con familiares declarados en SIRADIG: valor
 * mensual vigente × meses declarados × porcentaje, contra la deducción por
 * cónyuge y por hijos computada en el último pago del mes (acumulada del año:
 * no se suman los pagos). Marca también la deducción computada sin familiares.
 */
function runM4pCargasFamiliaCalculo(_primaryRows, _tabRows, mapping) {
  const e = sinPaquete(mapping); if (e) return e;
  const { paquete: p, period } = mapping;
  const motivos = motivosDe('m4p_cargas_familia', mapping);
  if (motivos.length) return noCorrio(period, motivos);

  const cc = colsAncla(p, 'ded_cony'), ch = colsAncla(p, 'ded_hijos');
  if (!cc.length || !ch.length) {
    return noCorrio(period, [['ded_cony', cc], ['ded_hijos', ch]].filter(([, v]) => !v.length).map(([k]) => faltaAncla(p, k)));
  }
  const anio = Number(period.slice(0, 4)), m = Number(period.slice(5));
  const ini = primerDia(period), fin = ultimoDia(period);
  const legs = p.liquidados(period);
  const setLegs = new Set(legs);
  const vig = siradigPorLegajo(p.tablas.siradig_familiares, setLegs, anio, p.keyFn);
  const hayAnt = usable(mapping, 'siradig_familiares_anterior');
  const ant = hayAnt ? siradigPorLegajo(p.tablas.siradig_familiares_anterior, setLegs, anio, p.keyFn) : new Map();
  const hayFechas = usable(mapping, 'rl_fechas');
  const fechasIg = fechasPorPago(mapping, 'FECHA_PAGO_IG_ST');
  const fechasBaja = fechasPorPago(mapping, 'FECHA_BAJA');

  const filas = [];
  let total = 0, sinFechaIg = 0, finales = 0, contraAnterior = 0;
  for (const l of legs) {
    const soc = p.sociedad.get(l);
    const k = pagoReferencia(p, period, l, [...cc, ...ch]);
    if (!k) continue;
    const claveF = `${k.leg}|${k.pago}|${k.imput}`;
    const comp = {
      C: centavos(cc.reduce((s, c) => s + (k.cols.get(c) || 0), 0)),
      H: centavos(ch.reduce((s, c) => s + (k.cols.get(c) || 0), 0)),
    };
    const pago = k.pago;
    // Meses de la deducción: los de la fecha de pago de Ganancias del pago (criterio de Guille, 04/12/2026).
    const fIg = fechasIg.get(claveF) || null;
    let mesTope = m;                   // sin la fecha de Ganancias: criterio anterior (mes del pago)
    if (!fIg) sinFechaIg++;
    else if (Number(fIg.slice(0, 4)) > anio) mesTope = 12;
    else if (Number(fIg.slice(0, 4)) === anio) mesTope = Number(fIg.slice(5, 7));
    const final = !!fechasBaja.get(claveF) || (p.fases.get(l) || []).some(f => entre(f.baja, ini, fin));
    const fila = { legajo: l, familiares: 0, espC: null, compC: comp.C, difC: null, espH: null, compH: comp.H, difH: null,
      mesTope, final, pago, alerta: false, sugerencia: null, obs: '' };
    if (!vig.has(l)) {
      if (noCero(comp.C) || noCero(comp.H)) {
        filas.push({ ...fila, alerta: true,
          obs: `Deducción por cargas de familia computada en el pago del ${pago} (cónyuge ${pesos(comp.C)}, hijos ${pesos(comp.H)}) sin familiares en SIRADIG.` });
      }
      continue;
    }
    if (final) finales++;
    const opciones = contraQue(vig.get(l), ant.get(l) || [], pago);
    if (!opciones.length) {
      total += vig.get(l).length;
      filas.push({ ...fila, familiares: vig.get(l).length, alerta: true, obs: textoSinImportacion(vig.get(l), pago, hayAnt) });
      continue;
    }
    const resultados = opciones.map(([nombre, fs]) => {
      const r = esperadoFamilia(p, fs, soc, anio, mesTope, final, fIg, nombre === 'anterior');
      const esp = { C: centavos(r.esp.C), H: centavos(r.esp.H) };
      const difs = r.problema ? [] : [['C', 'cónyuge'], ['H', 'hijos']].filter(([par]) => !igual(esp[par], comp[par]));
      return { nombre, filas: fs, esp, n: r.n, problema: r.problema, usadas: r.usadas, difs };
    });
    const elegido = resultados.find(r => !r.problema && !r.difs.length) || resultados[0];
    total += elegido.usadas;
    Object.assign(fila, { familiares: elegido.usadas, contra: elegido.nombre });
    if (!elegido.problema) {
      Object.assign(fila, { espC: elegido.esp.C, espH: elegido.esp.H,
        difC: centavos(comp.C - elegido.esp.C), difH: centavos(comp.H - elegido.esp.H) });
    }
    if (!elegido.problema && !elegido.difs.length) {
      if (elegido.nombre === 'anterior') contraAnterior++;
      filas.push(fila);
      continue;
    }
    let extra = ` Comparado contra ${textoImportacion(elegido.nombre, elegido.filas)} y el pago del ${pago}`;
    extra += final
      ? `; liquidación final: año entero al valor vigente al ${fIg || '[FALTA: fecha de pago de Ganancias]'} (criterio de la base, fórmula del concepto 125; a validar por un analista)`
      : `; meses hasta ${String(mesTope).padStart(2, '0')}/${anio} por la fecha de pago de Ganancias ${fIg || '[FALTA: sin FECHA_PAGO_IG_ST, se usó el mes del pago]'}`;
    extra += '.';
    if (resultados.length > 1) extra += ` Tampoco cierra contra ${textoImportacion(resultados[1].nombre, resultados[1].filas)}.`;
    if (elegido.problema) {
      filas.push({ ...fila, alerta: true, obs: `No se pudo calcular lo esperado: ${elegido.problema}.${extra}` });
      continue;
    }
    const hayHi = elegido.filas.some(r => txt(r.PARENTESCO).toUpperCase() === 'HI');
    const obs = elegido.difs.map(([par, nom]) =>
      `Deducción por ${nom}: esperada ${pesos(elegido.esp[par])} (${elegido.n[par]} declarados${par === 'H' && hayHi ? ', hijo incapacitado al doble' : ''}), computada ${pesos(comp[par])}.`).join(' ');
    filas.push({ ...fila, alerta: true, obs: `${obs}${extra} Si es zona patagónica corresponde 1,22.` });
  }
  const base = { controlId: 'm4p_cargas_familia', period, parametrosCliente: [] };
  const alertas = filas.filter(f => f.alerta).length;
  if (total === 0 && !alertas) {
    return { ...base, filas: [], notas: contexto(p), conteos: { evaluados: 0, alertas: 0 },
      sinDato: `ningún legajo liquidado declaró cargas de familia en SIRADIG ${anio}.` };
  }
  const notas = contexto(p);
  notas.push('Esperado = valor mensual vigente (parámetros por sociedad 655 y 657) × meses declarados × porcentaje; hijo incapacitado (HI) al doble (Ley 20.628, art. 30 inc. b). '
    + 'Sólo cónyuge (C), hijo (H) e hijo incapacitado (HI): otro parentesco sale como "sin regla". '
    + `Los meses se cuentan hasta el mes de la fecha de pago de Ganancias del pago (FECHA_PAGO_IG_ST), no del mes de liquidación; en las liquidaciones finales (${finales}), el año entero al valor vigente a esa fecha. `
    + 'Se compara el acumulado del último pago del mes (no la suma).');
  notas.push('Importación vigente posterior al pago: igual que el control 13 (vigente si la presentación es anterior al pago, anterior si se procesó antes; '
    + `${plural(contraAnterior, 'cerró', 'cerraron')} contra la anterior).`
    + (hayAnt ? '' : ' El paquete no trae la importación anterior (siradig_familiares_anterior).'));
  if (!hayFechas || sinFechaIg) {
    notas.push(`${plural(sinFechaIg, 'legajo', 'legajos')} sin fecha de pago de Ganancias (${hayFechas ? 'rl_fechas no trae la fila' : 'el paquete no trae rl_fechas'}): para ellos se usó el criterio anterior, meses hasta el mes del pago.`);
  }
  notas.push(`${plural(total, 'familiar declarado', 'familiares declarados')} en ${plural(filas.filter(f => f.familiares).length, 'legajo', 'legajos')}.`);
  return { ...base, filas, notas, familiares: total, finales,
    conteos: { evaluados: filas.length, alertas } };
}

// ── 19 Parámetros con vigencia ───────────────────────────────────────────────

/** El código de una fórmula sin los comentarios (en Meta4 el comentario arranca con un apóstrofo). */
function codigoFormula(texto) {
  return String(texto ?? '').split(/\r\n|\r|\n/).map(l => l.split("'", 1)[0].trim()).filter(Boolean).join('\n');
}

/** Map concepto → código de su fórmula vigente, o null si el paquete no trae las fórmulas. */
function formulasVigentes(mapping) {
  if (!usable(mapping, 'formulas_vigentes')) return null;
  const out = new Map();
  for (const r of mapping.paquete.tablas.formulas_vigentes) {
    const k = idNum(r.ID_CONCEPTO);
    if (!/^-?\d+$/.test(k)) continue;
    out.set(k, `${out.get(k) || ''}\n${codigoFormula(r.LONG_INFO)}`);
  }
  for (const [k, v] of out) out.set(k, v.trim());
  return out;
}

const escRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\-]/g, '\\$&');
/** Cómo una fórmula nombra a un concepto: #606 o @606, y VAL_x.VALOR(…, 606, …). */
const reRef = (idc) => new RegExp(`[#@]{1,2}0*${escRe(idc)}(?!\\d)`);
const reVal = (idc) => new RegExp(`VAL_[\\p{L}\\p{N}_]+\\.VALOR\\s*\\([^,()]*,\\s*0*${escRe(idc)}\\s*[,)]`, 'iu');
/** En Meta4, RESULTADO dentro de la fórmula propia es el valor que viene de la tabla. */
const RE_RESULTADO = /(?<![\p{L}\p{N}_])RESULTADO(?![\p{L}\p{N}_])/iu;

/**
 * ¿Alguna fórmula vigente usa el valor que el parámetro tiene en la tabla?
 * (`_c19_usado`). Se usa si (1) el concepto toma su valor de la tabla: no
 * tiene código propio, o su código se lee a sí mismo, o usa RESULTADO, u otra
 * fórmula lo lee con VAL_x.VALOR; y (2) otra fórmula lo usa. Sin fórmulas
 * bajadas, se toma como usado.
 */
function parametroUsado(idc, formulas) {
  if (!formulas) return { usado: true, motivo: '' };
  const ref = reRef(idc), val = reVal(idc);
  const propio = formulas.get(idc) || '';
  const otras = [...formulas].filter(([k]) => k !== idc).map(([, t]) => t);
  const leeTabla = !propio || val.test(propio) || ref.test(propio) || RE_RESULTADO.test(propio) || otras.some(t => val.test(t));
  if (!leeTabla) return { usado: false, motivo: 'su fórmula calcula el valor sin leer la tabla' };
  if (!otras.some(t => ref.test(t) || val.test(t))) return { usado: false, motivo: 'ninguna otra fórmula vigente lo usa' };
  return { usado: true, motivo: '' };
}

/** Conceptos cuya fórmula vigente lee el parámetro, más el propio concepto del parámetro (`_c19_lectores`). */
function lectoresDe(idc, formulas) {
  const out = new Set([idc]);
  if (!formulas || !formulas.size) return out;
  const ref = reRef(idc), val = reVal(idc);
  for (const [k, t] of formulas) if (k !== idc && (ref.test(t) || val.test(t))) out.add(k);
  return out;
}

/** ¿Alguna fila tiene vigencia ese día? */
const cubierto = (filas, dia) => filas.some(x => x.ini <= dia && dia <= x.fin);

/** Tramos sin ninguna vigencia entre dos días, incluidos (`_c19_huecos`). */
function huecos(filas, desde, hasta) {
  const out = [];
  let cursor = desde;
  const orden = [...filas].sort((a, b) => a.ini.localeCompare(b.ini) || a.fin.localeCompare(b.fin));
  for (const { ini, fin } of orden) {
    if (fin < cursor) continue;
    if (ini > cursor) { const f = diaMas(ini, -1); out.push([cursor, f < hasta ? f : hasta]); }
    const sig = diaMas(fin, 1);
    if (sig > cursor) cursor = sig;
    if (cursor > hasta) break;
  }
  if (cursor <= hasta) out.push([cursor, hasta]);
  return out.filter(([x, y]) => x <= y);
}

/** Por el nombre de la sociedad: 'de cierre anual de Ganancias', 'modelo' o ''. */
function claseSociedad(nombre) {
  const n = norm(nombre);
  if (n.includes('final') || n.includes('recalculo') || n.includes('cierre')) return 'de cierre anual de Ganancias';
  return n.includes('modelo') ? 'modelo' : '';
}

const add = (mapa, k, v) => { if (!mapa.has(k)) mapa.set(k, new Set()); mapa.get(k).add(v); };

/**
 * 19 de la v3. Agrupa los parámetros con vigencia por sociedad y concepto y
 * marca: dos filas con el mismo período y distinto valor, vigencias
 * superpuestas con distinto valor, y falta de valor en una paga que lo lee. Un
 * parámetro que se carga con vigencia de un día (la fecha de pago) pide valor
 * en cada fecha de pago del mes que lo lee, sólo si el mes anterior lo tenía.
 * El hueco en el que no cayó ninguna paga y el parámetro que ninguna fórmula usa
 * se avisan sin contar para el semáforo (Guille, 04/12/2026).
 */
function runM4pParametrosVigenciaCalculo(_primaryRows, _tabRows, mapping) {
  const e = sinPaquete(mapping); if (e) return e;
  const { paquete: p, period } = mapping;
  const motivos = motivosDe('m4p_parametros_vigencia', mapping);
  if (motivos.length) return noCorrio(period, motivos);

  const [a, m] = period.split('-').map(Number);
  const mesIni = primerDia(period), mesFin = ultimoDia(period);
  const legs = p.liquidados(period);
  const socs = new Set(legs.map(l => p.sociedad.get(l)).filter(Boolean));
  const notas = contexto(p);
  const notasSoc = [];

  // Sociedades sin legajos (modelo, cierre anual, otras): se informan aparte, no se controlan.
  const nombresSoc = new Map((p.tablas.sociedades || []).map(r => [txt(r.ID_SOCIEDAD), txt(r.N_SOCIEDAD)]));
  const conLegajos = new Set(p.sociedad.values());
  for (const t of ['hist_empresas_base', 'hist_empresas', 'fases_alta']) {
    for (const r of p.tablas[t] || []) if (txt(r.ID_SOCIEDAD)) conLegajos.add(txt(r.ID_SOCIEDAD));
  }
  const aparte = new Map();
  for (const r of p.tablas.val_sociedad) {
    const s = txt(r.ID_SOCIEDAD);
    if (!socs.has(s)) aparte.set(s, (aparte.get(s) || 0) + 1);
  }
  for (const s of [...aparte.keys()].sort()) {
    const clase = claseSociedad(nombresSoc.get(s) || '');
    notasSoc.push(`Sociedad ${s}${nombresSoc.get(s) ? ` "${nombresSoc.get(s)}"` : ''} (${conLegajos.has(s) ? 'sin legajos liquidados en el mes' : 'sin legajos'}`
      + `${clase ? `; por el nombre, ${clase}` : ''}): ${plural(aparte.get(s), 'fila', 'filas')} de parámetros, no se controla.`);
  }

  // Fechas en que se leen los parámetros: pagos que calculan aportes (y su fecha de pago de Ganancias).
  const colJub = colAncla(p, 'jub');
  const fechasIg = fechasPorPago(mapping, 'FECHA_PAGO_IG_ST');
  const pagos = new Map();          // sociedad → fechas de pago con aportes
  const lecturas = new Map();       // sociedad → esas fechas y sus fechas de pago de Ganancias
  const pagasCol = new Map();       // columna → 'sociedad|fecha de pago' donde algún legajo tiene importe
  let ventanaIni = null;
  for (const k of pagosDe(p).porClave.values()) {
    if (ventanaIni === null || k.pago < ventanaIni) ventanaIni = k.pago;
    const s = p.sociedad.get(k.leg);
    for (const [col, v] of k.cols) if (noCero(v)) add(pagasCol, col, `${s}|${k.pago}`);
    if (colJub && !noCero(k.cols.get(colJub))) continue;     // paga que no calcula aportes (anticipo, adelanto)
    add(pagos, s, k.pago);
    add(lecturas, s, k.pago);
    const fi = fechasIg.get(`${k.leg}|${k.pago}|${k.imput}`);
    if (fi) add(lecturas, s, fi);
  }
  if (!colJub) {
    notas.push(`Sin columna de jubilación (${p.tablas.conceptos ? faltaAncla(p, 'jub') : 'el paquete no trae el catálogo de conceptos'}): se toman todas las pagas.`);
  }
  ventanaIni = ventanaIni || mesIni;

  // Tipos de pago: en qué tipos tuvo importe cada columna, y qué tipos tiene cada paga.
  // Si un concepto que lee el parámetro tuvo importe en un tipo de pago, en todas
  // las pagas de ese tipo se espera el valor (auditor del script, 04/12/2026).
  const tpCol = new Map(), tpPaga = new Map();
  for (const t of p.todasLasEntradas()) {
    if (!t.tp) continue;
    add(tpPaga, `${t.sociedad ?? ''}|${t.pago}`, t.tp);
    for (const col of t.cols.keys()) add(tpCol, col, t.tp);
  }

  // Empresas de los legajos liquidados, vigentes en el mes.
  const setLegs = new Set(legs);
  const empresas = new Set();
  for (const r of p.tablas.hist_empresas || []) {
    const i = fechaPaquete(r.FEC_INICIO), f = fechaPaquete(r.FEC_FIN);
    if (setLegs.has(p.keyFn(r.ID_EMPLEADO)) && i && i <= mesFin && (!f || f >= mesIni) && txt(r.ID_EMPRESA)) empresas.add(txt(r.ID_EMPRESA));
  }

  // Filas por sociedad y concepto: los parámetros por sociedad y, para la empresa controlada, los de la empresa.
  const filasDe = new Map();        // 'sociedad|concepto' → [{ ini, fin, valor, nivel }]
  const nombreCon = new Map();
  const sinValor = [];              // 'sociedad concepto' de las filas con el valor vacío o ilegible
  const sumar = (soc, r, nivel) => {
    const ini = fechaPaquete(r.FEC_INICIO);
    if (!ini) return;
    const k = `${soc}|${idNum(r.ID_CONCEPTO)}`;
    const valor = numPaquete(r.VALOR);
    if (valor === null) sinValor.push(`sociedad ${soc} concepto ${idNum(r.ID_CONCEPTO)}`);
    if (!filasDe.has(k)) filasDe.set(k, []);
    filasDe.get(k).push({ ini, fin: fechaPaquete(r.FEC_FIN) || FIN_ABIERTO, valor, nivel });
    if (!nombreCon.has(k)) nombreCon.set(k, txt(r.NOMBRE_LARGO));
  };
  for (const r of p.tablas.val_sociedad) if (socs.has(txt(r.ID_SOCIEDAD))) sumar(txt(r.ID_SOCIEDAD), r, 'sociedad');
  if (!usable(mapping, 'val_empresa')) {
    notasSoc.push('El paquete no trae lo cargado por empresa (val_empresa): sólo se miran los parámetros por sociedad.');
  } else if (valEmpresaSinSociedad(p)) {
    const n = p.tablas.val_empresa.filter(r => empresas.has(txt(r.ID_EMPRESA))).length;
    notasSoc.push(`val_empresa no trae la sociedad de cada fila (columna ID_SOCIEDAD): ${plural(n, 'fila', 'filas')} de la empresa ${[...empresas].sort().join(', ') || '—'} no se miraron.`);
  } else {
    for (const r of p.tablas.val_empresa) {
      if (socs.has(txt(r.ID_SOCIEDAD)) && empresas.has(txt(r.ID_EMPRESA))) {
        sumar(txt(r.ID_SOCIEDAD), r, `empresa ${txt(r.ID_EMPRESA)} tipo ${txt(r.ID_TIPO_APLICACION)}`);
      }
    }
  }
  const formulas = formulasVigentes(mapping);
  if (!formulas) notasSoc.push('Sin fórmulas vigentes en el paquete: se controlan todos los parámetros.');

  const filas = [];
  const conExtra = [], noUsados = [], puntuales = [], soloDic = [], sinEfecto = [], viejos = [];
  let evaluados = 0;
  const mesAnt = mesMas(period, -1);
  const claves = [...filasDe.keys()].map(k => k.split('|')).sort((x, y) => x[0].localeCompare(y[0]) || Number(x[1]) - Number(y[1]));
  for (const [soc, idc] of claves) {
    const ff = filasDe.get(`${soc}|${idc}`);
    const nom = nombreCon.get(`${soc}|${idc}`) || '';
    const fila = { sociedad: soc, concepto: idc, nombre: nom };
    const { usado, motivo } = parametroUsado(idc, formulas);
    if (!usado) {
      noUsados.push(`${idc} (${motivo})`);
      filas.push({ ...fila, caso: 'Sin uso', aviso: true, obs: `Ninguna fórmula vigente usa el valor de la tabla: ${motivo}. No se controla.` });
      continue;
    }
    // Pagas que leen este parámetro: las de aportes y las de las fórmulas que lo leen.
    // Se pide valor en cualquier paga donde se calculó una fórmula que lo lee, para no
    // tapar un parámetro que sólo se lee en pagas sin jubilación (Guille, 04/12/2026).
    const colsLect = [...lectoresDe(idc, formulas)].map(k => txt(p.conceptos.get(k)?.N_ACUMULADO).toUpperCase()).filter(c => c && p.colsRl.has(c));
    const extra = new Set();
    const tiposLect = new Set();
    for (const col of colsLect) {
      for (const sp of pagasCol.get(col) || []) { const [s, pg] = sp.split('|'); if (s === soc) extra.add(pg); }
      for (const tp of tpCol.get(col) || []) tiposLect.add(tp);
    }
    for (const [sp, tps] of tpPaga) {
      const [s, pg] = sp.split('|');
      if (s === soc && [...tps].some(tp => tiposLect.has(tp))) extra.add(pg);
    }
    const pagosSoc = pagos.get(soc) || new Set();
    const pagasP = new Set([...pagosSoc, ...extra]);
    const lectP = new Set([...(lecturas.get(soc) || []), ...extra]);
    const nuevas = [...extra].filter(x => !pagosSoc.has(x) && entre(x, mesIni, mesFin)).sort();
    if (nuevas.length) conExtra.push(`${idc} (${nuevas.join(', ')})`);
    if (!ff.some(x => x.fin >= ventanaIni && x.ini <= mesFin)) {
      // Ninguna vigencia toca la ventana del paquete: es un parámetro que se dejó de cargar hace tiempo.
      viejos.push(`${idc} (última vigencia hasta el ${ff.map(x => x.fin).sort().pop()})`);
      continue;
    }
    evaluados++;
    const defectos = [];
    // 1) Filas del mismo nivel con el mismo período o superpuestas y valor distinto.
    const porNivel = new Map();
    for (const x of ff) { if (!porNivel.has(x.nivel)) porNivel.set(x.nivel, []); porNivel.get(x.nivel).push(x); }
    for (const fn0 of porNivel.values()) {
      const fn = fn0.filter(x => x.valor !== null)
        .sort((x, y) => x.ini.localeCompare(y.ini) || x.fin.localeCompare(y.fin) || x.valor - y.valor);
      const per = new Map();
      for (const x of fn) add(per, `${x.ini}|${x.fin}`, x.valor);
      for (const k of [...per.keys()].sort()) {
        if (per.get(k).size > 1) {
          const [i, f] = k.split('|');
          defectos.push(`dos filas ${i} a ${f} con valores distintos (${[...per.get(k)].sort((x, y) => x - y).map(pesos).join(', ')})`);
        }
      }
      for (let x = 0; x < fn.length; x++) {
        for (let y = x + 1; y < fn.length; y++) {
          const u = fn[x], v = fn[y];
          if ((u.ini !== v.ini || u.fin !== v.fin) && v.ini <= u.fin && u.ini <= v.fin && !igual(u.valor, v.valor)) {
            defectos.push(`vigencias superpuestas con valor distinto: ${u.ini}..${u.fin} = ${pesos(u.valor)} y ${v.ini}..${v.fin} = ${pesos(v.valor)}`);
          }
        }
      }
    }
    const enVentana = ff.filter(x => x.fin >= ventanaIni && x.ini <= mesFin);
    if (enVentana.some(x => x.ini === x.fin)) {
      // 2a) Se carga con la fecha de pago (vigencia de un día): se pide valor en cada
      //     paga del mes que lo lee, sólo si el mes anterior también lo tenía (si no,
      //     es de un pago puntual).
      const ant = [...pagasP].filter(x => x.slice(0, 7) === mesAnt);
      if (!ant.some(x => cubierto(ff, x))) puntuales.push(idc);
      else {
        const sin = [...pagasP].filter(x => entre(x, mesIni, mesFin) && !cubierto(ff, x)).sort();
        if (sin.length) defectos.push(`sin valor en las pagas del mes que lo leen (con aportes o con una fórmula que lo usa) ${sin.join(', ')} (el mes anterior sí tenía)`);
      }
    } else {
      // 2b) Vigencias continuas: huecos dentro de la ventana del paquete.
      const previas = ff.filter(x => Number(x.ini.slice(0, 4)) < a);
      if (m !== 12 && previas.length && previas.every(x => x.ini.slice(5, 7) === '12')) {
        soloDic.push(idc);              // se carga sólo en diciembre (así viene de años anteriores)
      } else {
        // Hasta el cierre del mes: una fecha de Ganancias del mes siguiente lee
        // valores que todavía no tienen por qué estar cargados.
        const lect = [...lectP].filter(x => x <= mesFin).sort();
        const primera = ff.map(x => x.ini).sort()[0];
        const desde = primera > ventanaIni ? primera : ventanaIni;
        for (const [g0, g1] of huecos(ff, desde, mesFin)) {
          const afect = lect.filter(x => x >= g0 && x <= g1);
          if (afect.length) {
            defectos.push(`sin valor del ${g0} al ${g1}, y hay pagas que lo leen en ese tramo (${afect.slice(0, 6).join(', ')}${afect.length > 6 ? ` y ${afect.length - 6} más` : ''})`);
          } else {
            sinEfecto.push(`${soc} ${idc} del ${g0} al ${g1}`);
            filas.push({ ...fila, caso: 'Hueco sin efecto', aviso: true, obs: `Sin valor del ${g0} al ${g1}; ninguna paga que lo lee cayó en ese tramo.` });
          }
        }
      }
    }
    const conEmpresa = ff.some(x => x.nivel !== 'sociedad');
    for (const df of defectos) {
      filas.push({ ...fila, caso: df.startsWith('sin valor') ? 'Sin valor' : 'Valores distintos', alerta: true, sugerencia: null,
        obs: `${df[0].toUpperCase()}${df.slice(1)}${conEmpresa ? ' (con lo cargado por empresa)' : ''}.` });
    }
  }

  const corta = (xs) => xs.slice(0, 15).join('; ') + (xs.length > 15 ? ` y ${xs.length - 15} más` : '');
  notas.push(`Se agrupa por sociedad y concepto (parámetros por sociedad${usable(mapping, 'val_empresa') && !valEmpresaSinSociedad(p) ? ` más lo cargado para la empresa ${[...empresas].sort().join(', ') || '[FALTA: sin empresa en la historia de empresas]'}` : ''}). `
    + (formulas ? 'Sólo parámetros que usa alguna fórmula vigente; s' : 'S') + 'e pide valor en las pagas que calculan aportes (y en su fecha de pago de Ganancias) y en las pagas donde se calculó una fórmula que lee el parámetro; '
    + 'un parámetro cargado por fecha de pago se pide sólo si el mes anterior lo tenía; uno que se carga sólo en diciembre no se pide el resto del año; un hueco en el que no cayó ninguna paga se avisa y no cuenta.');
  if (noUsados.length) notas.push(`No usados por ninguna fórmula (${noUsados.length}): ${corta(noUsados)}.`);
  if (viejos.length) notas.push(`Sin ninguna vigencia desde el ${ventanaIni} (se dejaron de cargar, no se piden): ${viejos.join(', ')}.`);
  if (puntuales.length) notas.push(`De pago puntual (sin valor el mes anterior, no se piden): ${puntuales.join(', ')}.`);
  if (soloDic.length) notas.push(`Se cargan sólo en diciembre (no se piden en ${String(m).padStart(2, '0')}): ${soloDic.join(', ')}.`);
  if (sinEfecto.length) notas.push(`Huecos sin efecto (ninguna paga cayó ahí): ${sinEfecto.join('; ')}.`);
  if (conExtra.length) notas.push(`Pagas del mes sin aportes que igual leen el parámetro (por una fórmula que lo usa): ${corta(conExtra)}.`);
  if (sinValor.length) notas.push(`${plural(sinValor.length, 'fila', 'filas')} de parámetros con el valor vacío o ilegible (${corta([...new Set(sinValor)])}): cuentan para la vigencia, no para comparar valores.`);
  notas.push(...notasSoc);

  const clave = (f) => `${f.sociedad}|${f.concepto}`;
  const base = { controlId: 'm4p_parametros_vigencia', period, parametrosCliente: [], notas, sociedades: [...socs].sort() };
  if (evaluados === 0 && !filas.some(f => f.alerta)) {
    return { ...base, filas: [], conteos: { evaluados: 0, alertas: 0, avisos: 0 },
      sinDato: socs.size
        ? `ningún parámetro con vigencia de la sociedad ${[...socs].sort().join(', ')} para controlar en el período.`
        : 'no hay legajos liquidados con sociedad en el período.' };
  }
  return { ...base, filas,
    conteos: { evaluados, alertas: new Set(filas.filter(f => f.alerta).map(clave)).size,
      avisos: new Set(filas.filter(f => f.aviso).map(clave)).size } };
}

// ── Lo que el control no miró ("listo con menos") ───────────────────────────

function conLoQueNoMiro(controlId, calcular) {
  return (primaryRows, tabRows, mapping) => {
    const res = calcular(primaryRows, tabRows, mapping);
    if (!res || res.error || !mapping?.carga) return res;
    const sinMirar = sinMirarDe(controlId, mapping);
    return sinMirar.length ? { ...res, sinMirar } : res;
  };
}

export const runM4pAportesSac = conLoQueNoMiro('m4p_aportes_sac', runM4pAportesSacCalculo);
export const runM4pSiradig = conLoQueNoMiro('m4p_siradig', runM4pSiradigCalculo);
export const runM4pCargasFamilia = conLoQueNoMiro('m4p_cargas_familia', runM4pCargasFamiliaCalculo);
export const runM4pParametrosVigencia = conLoQueNoMiro('m4p_parametros_vigencia', runM4pParametrosVigenciaCalculo);

// ── summarize: uno para los cuatro ───────────────────────────────────────────

const TITULOS = {
  m4p_aportes_sac: 'Aportes sobre SAC',
  m4p_siradig: 'SIRADIG: deducciones declaradas contra cargadas',
  m4p_cargas_familia: 'Cargas de familia',
  m4p_parametros_vigencia: 'Parámetros con vigencia',
};

/** La unidad que cuenta cada control. El 19 no cuenta legajos: cuenta parámetros (sociedad + concepto). */
const UNIDAD = {
  m4p_aportes_sac: { unit: 'legajo', uno: 'legajo', muchos: 'legajos' },
  m4p_siradig: { unit: 'legajo', uno: 'legajo', muchos: 'legajos' },
  m4p_cargas_familia: { unit: 'legajo', uno: 'legajo', muchos: 'legajos' },
  m4p_parametros_vigencia: { unit: 'parametro', uno: 'parámetro', muchos: 'parámetros' },
};

/** El 19 avisa sin frenar (criterio de Guille del 04/12/2026): su semáforo nunca pasa de amarillo. */
const TECHO_AVISO = new Set(['m4p_parametros_vigencia']);

const SIN_RESUMEN = ['signed', 'buckets', 'group', 'cause', 'top', 'keys'];

function textoSinMirar(results) {
  const xs = results.sinMirar || [];
  return xs.length ? `Corrió con menos: ${xs.join('; ')} (al paquete le faltó una tabla o columna que no es imprescindible).` : null;
}

function summarizeM4pFiscal(results) {
  if (results.error) {
    return {
      status: 'error', headline: results.error, insights: [],
      unit: null, unitsTotal: null, unitsWithDiff: null,
      diffTotalAmount: null, worstCase: null, contextNote: null,
      resumen: resumenStats({ unit: null, rows: [], notApplicable: SIN_RESUMEN }),
    };
  }
  const u = UNIDAD[results.controlId];
  const titulo = TITULOS[results.controlId];
  const sinMirar = textoSinMirar(results);
  const insightsSinMirar = sinMirar ? [{ type: 'warning', label: sinMirar }] : [];
  const notas = (results.notas || []).map(n => ({ type: 'info', label: n }));
  if (results.sinDato) {
    return {
      status: 'info', headline: `${titulo}: ${results.sinDato}`, insights: [...insightsSinMirar, ...notas],
      unit: u.unit, unitsTotal: 0, unitsWithDiff: 0, semaforoFloor: 'warn',
      diffTotalAmount: null, worstCase: null, contextNote: null,
      resumen: resumenStats({ unit: null, rows: [], notApplicable: SIN_RESUMEN }),
    };
  }
  const { evaluados, alertas, avisos } = results.conteos;
  return {
    status: alertas ? 'warning' : 'success',
    headline: evaluados === 0
      ? `${titulo}: nada para evaluar en el período.`
      : `${titulo}: ${alertas} de ${plural(evaluados, u.uno, u.muchos)} para revisar.`,
    insights: [
      ...insightsSinMirar,
      ...(avisos ? [{ type: 'info', label: `${plural(avisos, u.uno, u.muchos)} con aviso, que no cuenta para el semáforo.` }] : []),
      ...notas,
    ],
    ...(TECHO_AVISO.has(results.controlId) ? { semaforoCeiling: 'warn' } : {}),
    unit: u.unit,
    unitsTotal: evaluados,
    unitsWithDiff: alertas,
    // Un control que no evaluó nada no sale verde (D-107).
    ...(evaluados === 0 ? { semaforoFloor: 'warn' } : {}),
    diffTotalAmount: null,
    worstCase: null,
    contextNote: 'Hallazgos "a revisar": la sugerencia del control va al lado de cada uno.',
    resumen: resumenStats({
      unit: null,
      rows: [],
      notApplicable: SIN_RESUMEN,
      bridge: {
        kind: 'counts',
        title: `${u.muchos[0].toUpperCase()}${u.muchos.slice(1)} evaluados y para revisar`,
        steps: [
          { label: `${u.muchos[0].toUpperCase()}${u.muchos.slice(1)} evaluados`, amount: evaluados, tone: 'ink' },
          { label: 'Para revisar', amount: alertas, tone: 'accent' },
        ],
      },
    }),
  };
}

export const summarizeM4pAportesSac = summarizeM4pFiscal;
export const summarizeM4pSiradig = summarizeM4pFiscal;
export const summarizeM4pCargasFamilia = summarizeM4pFiscal;
export const summarizeM4pParametrosVigencia = summarizeM4pFiscal;

// ── Pantalla de resultados ───────────────────────────────────────────────────

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
const SUGERENCIA = { explicado: 'Probablemente explicado', real: 'Probablemente real' };
const cant = (v) => (v === null || v === undefined ? '—' : v.toLocaleString('es-AR', { maximumFractionDigits: 2 }));

/** Columnas de la planilla y del CSV por control. */
function columnasFiscal(results) {
  const id = results.controlId;
  const legajo = { key: 'legajo', label: 'Legajo', band: 'Legajo', cell: f => esc(f.legajo), csv: f => f.legajo };
  const obs = { key: 'obs', label: 'Observación', band: 'Revisión', cell: f => esc(f.obs || '—'), csv: f => f.obs || '' };
  const sug = { key: 'sugerencia', label: 'Sugerencia del control', band: 'Revisión', close: true,
    cell: f => esc(SUGERENCIA[f.sugerencia] || '—'), csv: f => SUGERENCIA[f.sugerencia] || '' };
  const num = (key, label, band, extra = {}) => ({ key, label, band, num: true, csv: f => fmtNum(f[key]), ...extra });
  if (id === 'm4p_aportes_sac') {
    return [legajo,
      num('sac', 'SAC pagado', 'SAC'),
      { key: 'dias', label: 'Días del semestre', sub: 'para el tope', band: 'SAC', cell: f => esc(cant(f.dias)), csv: f => cant(f.dias) },
      num('tope', 'Tope de aportes', 'SAC', { close: true }),
      num('baseEsp', 'Base esperada', 'Base del SAC', { sub: 'menor entre SAC y tope × días / 360' }),
      num('baseM4', 'Base de Meta4', 'Base del SAC', { sub: 'SAC imponible' }),
      num('dif', 'Diferencia', 'Base del SAC', { close: true, sub: results.conBaseMeta4 ? 'Meta4 − esperada' : 'aportes liquidados − esperados' }),
      obs, sug];
  }
  if (id === 'm4p_siradig') {
    return [legajo,
      { key: 'caso', label: 'Caso', band: 'Diferencia', cell: f => esc(f.caso), csv: f => f.caso },
      num('importe', 'Importe', 'Diferencia'),
      { key: 'pago', label: 'Pago comparado', band: 'Diferencia', close: true, cell: f => esc(f.pago || '—'), csv: f => f.pago || '' },
      obs, sug];
  }
  if (id === 'm4p_cargas_familia') {
    return [legajo,
      { key: 'familiares', label: 'Familiares', sub: 'declarados en SIRADIG', band: 'Declarado', cell: f => esc(cant(f.familiares)), csv: f => cant(f.familiares) },
      { key: 'mesTope', label: 'Meses hasta', sub: 'mes de la fecha de pago de Ganancias', band: 'Declarado', close: true,
        cell: f => esc(f.final ? 'año entero (final)' : String(f.mesTope).padStart(2, '0')), csv: f => (f.final ? 'año entero (final)' : String(f.mesTope).padStart(2, '0')) },
      num('espC', 'Esperada', 'Cónyuge'), num('compC', 'Computada', 'Cónyuge'), num('difC', 'Diferencia', 'Cónyuge', { close: true }),
      num('espH', 'Esperada', 'Hijos'), num('compH', 'Computada', 'Hijos'), num('difH', 'Diferencia', 'Hijos', { close: true }),
      obs, sug];
  }
  return [
    { key: 'sociedad', label: 'Sociedad', band: 'Parámetro', cell: f => esc(f.sociedad), csv: f => f.sociedad },
    { key: 'concepto', label: 'Concepto', band: 'Parámetro', cell: f => esc(f.concepto), csv: f => f.concepto },
    { key: 'nombre', label: 'Nombre', band: 'Parámetro', close: true, cell: f => esc(f.nombre || '—'), csv: f => f.nombre || '' },
    { key: 'caso', label: 'Caso', band: 'Revisión', cell: f => esc(f.caso), csv: f => f.caso },
    obs];
}

/** Cómo se nombra una fila: el legajo, o el parámetro (sociedad y concepto) en el 19. */
const quien = (results, f) => (results.controlId === 'm4p_parametros_vigencia'
  ? `Sociedad ${f.sociedad}, concepto ${f.concepto}${f.nombre ? ` ${f.nombre}` : ''}`
  : `Legajo ${f.legajo}`);

function renderResumenTab(panel, results) {
  const { evaluados, alertas, avisos } = results.conteos;
  const id = results.controlId;
  const u = UNIDAD[id];
  renderVerdict(panel, {
    tone: alertas ? 'warn' : 'ok',
    title: `${TITULOS[id]}: ${alertas} para revisar de ${plural(evaluados, u.uno, u.muchos)}`,
    body: 'Todos los hallazgos salen "a revisar". La sugerencia del control (probablemente explicado o '
      + 'probablemente real) es una pista, no una clasificación: la decide el analista.',
  });

  const U = `${u.muchos[0].toUpperCase()}${u.muchos.slice(1)}`;
  const tiles = [{ label: `${U} evaluados`, value: evaluados }, { label: 'Para revisar', value: alertas, tone: alertas ? 'warn' : undefined }];
  if (id === 'm4p_siradig') {
    tiles.push({ label: 'Con presentación SIRADIG', value: results.conPresentacion, sub: `de ${results.liquidados} liquidados` });
    if (results.sinImportacion) tiles.push({ label: 'Sin poder comparar', value: results.sinImportacion, sub: 'el SIRADIG se importó después del pago', tone: 'warn' });
  }
  if (id === 'm4p_cargas_familia') {
    tiles.push({ label: 'Familiares declarados', value: results.familiares, sub: results.finales ? `${results.finales} en liquidación final` : 'cónyuge e hijos' });
  }
  if (id === 'm4p_parametros_vigencia') {
    tiles.push({ label: 'Semáforo', value: 'aviso', sub: 'este control avisa sin frenar: nunca sale en rojo' });
    if (avisos) tiles.push({ label: 'Avisos', value: avisos, sub: 'huecos sin efecto y parámetros sin uso; no cuentan para el semáforo' });
  }
  renderTiles(panel, tiles);

  const items = results.filas.filter(f => f.alerta || f.aviso).sort((x, y) => Number(!!y.alerta) - Number(!!x.alerta)).slice(0, 12).map(f => ({
    sev: f.sugerencia === 'explicado' || (f.aviso && !f.alerta) ? 'lo' : 'hi',
    who: quien(results, f),
    what: f.obs || 'Para revisar',
    why: f.aviso && !f.alerta ? 'Aviso: no cuenta para el semáforo' : SUGERENCIA[f.sugerencia] || 'Sin sugerencia del control',
  }));
  if (items.length) renderIssues(panel, { heading: 'Por dónde empezar', items });

  const checks = [];
  const sinMirar = textoSinMirar(results);
  if (sinMirar) checks.push({ ok: false, label: sinMirar });
  for (const n of results.notas || []) checks.push({ ok: true, label: n });
  if (checks.length) renderChecks(panel, { heading: 'Chequeos y notas', items: checks });
}

function renderPlanillaTab(panel, results) {
  const columns = columnasFiscal(results);
  const headers = columns.map(c => c.label);
  const rowsCsv = () => results.filas.map(f => columns.map(c => c.csv(f)));
  const u = UNIDAD[results.controlId];
  const esParametros = results.controlId === 'm4p_parametros_vigencia';
  renderPlanillaPanel(panel, {
    rows: results.filas,
    columns,
    unitLabel: u.muchos,
    estadoDe: f => (f.alerta ? 'conDif' : 'centavo'),
    noAplica: {
      margen: `este control marca o no marca un ${u.uno}: no tiene un monto de diferencia`,
      sinComparar: `los ${u.muchos} sin dato salen como hallazgo, con su observación`,
    },
    getLabel: f => (esParametros ? `${f.sociedad} ${f.concepto} ${f.nombre}` : `${f.legajo}`),
    searchLabel: esParametros ? 'Buscar parámetro' : 'Buscar legajo',
    searchPlaceholder: esParametros ? 'Concepto…' : 'Legajo…',
    stickyCols: 1,
    onExport: (exportEl) => renderExportMenu(exportEl, {
      items: [
        { key: 'csv', label: '📄 Exportar CSV', desc: 'La tabla completa, sin formato.',
          action: () => downloadCsv(headers, rowsCsv(), `${results.controlId}_${results.period}.csv`) },
        { key: 'copy', label: '📋 Copiar la tabla', desc: 'Se pega directo en Excel.',
          action: () => copyRowsToClipboard(headers, rowsCsv()) },
      ],
      note: esParametros ? 'Lleva parámetros de la sociedad: es de uso interno del estudio.' : 'Lleva legajos e importes: es de uso interno del estudio.',
    }),
    emptyText: `Ningún ${u.uno} quedó con los filtros puestos.`,
    footnote: (shown) => `Mostrando ${shown.length} de ${results.filas.length}.`,
  });
}

function renderM4pFiscal(results, container) {
  if (results.error) {
    container.innerHTML = `<p class="text-muted" style="padding:var(--sp-4);">${esc(results.error)}</p>`;
    return;
  }
  container.innerHTML = '';
  if (results.sinDato) {
    renderVerdict(container, { tone: 'warn', title: `${TITULOS[results.controlId]}: no hay nada que medir`, body: esc(results.sinDato) });
    return;
  }
  if (results.filas.length === 0) {
    renderVerdict(container, { tone: 'ok', title: `${TITULOS[results.controlId]}: nada para revisar`,
      body: `Ningún ${UNIDAD[results.controlId].uno} quedó marcado.` });
    const checks = [];
    const sinMirar = textoSinMirar(results);
    if (sinMirar) checks.push({ ok: false, label: sinMirar });
    for (const n of results.notas || []) checks.push({ ok: true, label: n });
    if (checks.length) renderChecks(container, { heading: 'Chequeos y notas', items: checks });
    return;
  }
  renderResumenDetalle(container, {
    controlId: results.controlId,
    conDiferencias: results.conteos.alertas > 0,
    resumen: (panel) => renderResumenTab(panel, results),
    planilla: (panel) => renderPlanillaTab(panel, results),
  });
}

export const renderM4pAportesSacResults = renderM4pFiscal;
export const renderM4pSiradigResults = renderM4pFiscal;
export const renderM4pCargasFamiliaResults = renderM4pFiscal;
export const renderM4pParametrosVigenciaResults = renderM4pFiscal;
