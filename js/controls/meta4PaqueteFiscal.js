// meta4PaqueteFiscal.js — Controles 03, 13, 14 y 19 del paquete de Meta4
//
// El 03 y el 19 vienen de `correr_controles_v3.py` (el script general de
// controles ADP, carpeta de Migraciones, fuera de este repo): las funciones
// c03_sac y c19_parametros, reescritas en JS. El 13 y el 14 siguen el criterio
// del Control IG de H&A (decisión de Guille del 05/12/2026): leen el ZIP del
// F.572 que se baja de ARCA y lo comparan contra lo importado en Meta4. El
// paquete lo arma `armarPaquete` (meta4Paquete.js) y acá se le hacen las
// preguntas. Ver specs/importador-paquete-meta4.md §13.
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
//   · El 13 no mira pagos: compara el F.572 (ZIP de ARCA) contra las tablas del
//     SIRADIG importadas en Meta4. La identidad es el CUIL (tabla `empleados`).
//   · El 14 NO suma los pagos: las deducciones de Ganancias vienen acumuladas del
//     año y se repiten en cada pago, así que se toma el ÚLTIMO pago del mes que
//     tiene esas columnas. Sumar dos pagos daría el doble.
//   · El 19 no cuenta legajos: su unidad es el parámetro (sociedad + concepto).
//     Avisa sin frenar: su semáforo nunca pasa de amarillo.
//   · El 13 mide la importación: no mira lo que Ganancias tomó ni los topes.
//   · El 14 traduce el parentesco con el código de ARCA y usa la tabla acumulada
//     de ARCA del año (siradigArca.js), no los parámetros de la sociedad.
//   · En el 13 y el 14 la tolerancia es de un peso, y lo que no se puede
//     comparar sale marcado: nunca cuenta como coincidencia.
//
// Este módulo no importa meta4Paquete.js a propósito: meta4Paquete.js importa de
// acá `NECESIDADES_FISCAL`, y así no hay vuelta entre los dos.

import { comoLlego, fechaPaquete, numPaquete } from '../parsers/meta4PaqueteParser.js';
import { legajosDeFilas } from './consolidate.js';
import { totalByType, totalOtherJobs, onlyDigits, AVISOS_XML } from '../parsers/siradigXmlParser.js';
import { presentacionesDelZip, cambiosEntrePresentaciones } from './siradigZip.js';
import { RUBROS_SIRADIG, COLS_SIN_RUBRO, OTROS_EMPLEOS, NO_DEDUCIBLE_POR_ANIO, PARENTESCOS_ARCA, LETRAS_META4, NOMBRE_CATEGORIA,
  CARGAS_POR_ANIO, expectedDependents } from './siradigArca.js';
import { legajosDudosos, textoVariasSociedades } from './meta4PaqueteSociedades.js';
import { resumenStats, resumenPorLegajo } from './resumenStats.js';
import { sinMovimientosDe } from './semaforo.js';
import { renderVerdict } from '../ui/resultBlocks.js';
import { renderCasosDelPaquete } from '../ui/casosDelPaquete.js';
import { renderExportMenu } from '../ui/exportMenu.js';
import { downloadCsv, copyRowsToClipboard } from '../utils/exportData.js';
import { formatAmount as fmtNum } from '../utils/currency.js';
import { esMesDeSac } from '../utils/dates.js';
import { impactoDe, nadieLoUso, aQuien, sociedadFija } from './impactoParametro.js';

// ── Criterios (a la vista, para cambiarlos en un solo lugar) ─────────────────

/** Un peso: tolerancia de la base y de los aportes del SAC (TOLERANCIA_APORTES del script). */
const TOL_PESO = 1;
/** Un centavo: dos importes que tienen que ser iguales (TOLERANCIA_IGUAL del script). */
const TOL_IGUAL = 0.01;
/** Ruido del float: lo que el script hace exacto en Decimal, acá se compara con este margen. */
const EPS = 1e-7;

/** Un semestre tiene como máximo 180 días para el tope del SAC. */
const DIAS_SEMESTRE = 180;
/** Lo que se mueve la fracción del semestre por el redondeo de Meta4: seis decimales con días, cuatro con unidades. */
const REDONDEO_DIAS = 1e-6;
const REDONDEO_UNIDADES = 5e-5;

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
  ded_otras:  { ids: ['5059', '5058'], label: 'Deducción por otras cargas computada' },
};

/** Parámetros por sociedad: número de concepto y la palabra que tiene que estar en su nombre. */
const PARAM_SOCIEDAD = {
  tope:          { id: '606', palabra: 'tope' },
};

/** 03: en una liquidación final, unidades de egreso (fracción del semestre) y días de egreso, por semestre. */
const UNID_EGRESO = { 1: '3811', 2: '3821' };
const DIAS_EGRESO = { 1: '3814', 2: '3824' };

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
        sinElla: 'en una liquidación final sin días de SAC cargados no calcula los días desde la fecha de baja, todo SAC sin días sale para revisar y en un reingreso no separa lo del ingreso anterior' },
      { tabla: 'formulas_vigentes', falta: p => !p.colConcepto('5845') && !p.hayFormulas,
        sinElla: 'no reconoce el SAC pagado por conceptos propios del cliente (sale de la fórmula del SAC imponible)' },
    ],
    pide: [], archivos: [],
  },
  // 13 y 14: el ZIP del F.572 es un archivo del período (no viene en el paquete).
  // Sin él no hay contra qué comparar: el control queda en "necesita un dato".
  m4p_siradig: {
    tablas: ['siradig_deducciones', 'empleados'], meses: 0, anclas: [], tambienLee: ['siradig_familiares', 'siradig_anterior'],
    opcionales: [
      { tabla: 'siradig_retenciones', sinElla: 'no compara los otros empleos declarados (ganancia bruta, SAC y retención): quien los declaró sale marcado "sin comparar"' },
      { tabla: 'fases_alta', falta: p => !p.tablas.fases_alta,
        sinElla: 'no identifica las bajas: a todo el que presentó el F.572 y no quedó importado lo marca como activo' },
    ],
    pide: [], archivos: ['siradig'],
  },
  m4p_cargas_familia: {
    tablas: ['acumulado_largo', 'conceptos', 'siradig_familiares', 'empleados'], meses: 1, anclas: [],
    tambienLee: ['siradig_deducciones', 'siradig_retenciones', 'siradig_anterior'],
    opcionales: [
      { tabla: 'rl_fechas',
        sinElla: 'cuenta los meses hasta el mes del pago y no hasta el de la fecha de pago de Ganancias' },
      { tabla: 'fases_alta', falta: p => !p.tablas.fases_alta,
        sinElla: 'reconoce una liquidación final sólo por la fecha de baja cargada en el pago' },
    ],
    pide: [], archivos: ['siradig'],
  },
  m4p_parametros_vigencia: {
    tablas: ['acumulado_largo', 'val_sociedad'], meses: 1, anclas: [], tambienLee: ['hist_empresas_base', 'fases_alta', 'sociedades', 'normas', 'totales'],
    sociedad: 'los parámetros con vigencia son por sociedad',
    opcionales: [
      { tabla: 'formulas_vigentes', falta: p => !p.tablas.formulas_vigentes,
        sinElla: 'controla todos los parámetros, también los que ninguna fórmula usa' },
      { tabla: 'conceptos', falta: p => !p.tablas.conceptos,
        sinElla: 'pide valor en todas las pagas, sin distinguir las que calculan aportes' },
      { tabla: 'val_empresa', falta: (p, carga) => !p.tablas.val_empresa || !!carga?.faltantesPorTabla?.val_empresa?.length || valEmpresaSinSociedad(p),
        sinElla: 'no controla los parámetros cargados por empresa: sólo los mira para no marcar uno que falta en la sociedad' },
      { tabla: 'hist_empresas', falta: p => !p.tablas.hist_empresas,
        sinElla: 'no identifica la empresa de los legajos: no controla lo cargado por empresa' },
      { tabla: 'rl_fechas',
        sinElla: 'no pide valor en la fecha de pago de Ganancias de cada paga' },
    ],
    pide: [], archivos: [],
  },
};

/** Los archivos del período que piden estos controles (la pantalla los suma a los suyos). */
export const ARCHIVOS_FISCAL = {
  siradig: {
    label: 'ZIP del F.572 (SIRADIG)',
    ayuda: 'El «resultadosXML.zip» que el empleador baja de ARCA, sin descomprimir. Si se baja uno por mes, se cargan todos los del año: '
      + 'vale la última presentación de cada empleado, y SIRADIG informa qué cambió contra el mes anterior. No corresponde mezclar ZIP de empresas distintas: se toman por CUIL, '
      + 'sin separar por empresa.',
    acepta: '.zip', varios: true,
  },
};

/** 19: `val_empresa` trae filas pero no dice de qué sociedad son (el portero todavía no baja esa columna). */
const valEmpresaSinSociedad = (p) => (p.tablas.val_empresa || []).length > 0 && !(p.tablas.val_empresa || []).some(r => 'ID_SOCIEDAD' in r);

/**
 * Las tablas que un control lee y llegaron cortadas: las obligatorias, las
 * opcionales, las que lee sin que su falta cambie nada (`tambienLee`) y las dos
 * que usan todos (las columnas del acumulado y, si importa la empresa de cada
 * legajo, su historia). Con media tabla el control da un
 * resultado que parece completo: no corre.
 */
export function motivosCortadas(nec, carga, paquete) {
  const lee = new Set([...nec.tablas, ...(nec.opcionales || []).map(o => o.tabla), ...(nec.tambienLee || []), 'rl_columnas', ...(paquete?.usaEmpresas ? ['hist_empresas'] : [])]);
  return [...lee].filter(t => carga?.cortadas?.[t]).map(t => `la tabla ${t} ${comoLlego(carga.cortadas[t])}`);
}

/**
 * Lo que frena a un control: la misma cuenta que hace `evaluarNecesidades` con
 * la entrada de NECESIDADES_FISCAL (tablas, columnas, tablas cortadas, pagos del mes, sociedad).
 * La pantalla ya no ofrece correr un control que no puede; esto es para que
 * tampoco corra por otro camino (el corredor local, un test).
 */
function motivosDe(controlId, { carga, paquete, period, archivos }) {
  const nec = NECESIDADES_FISCAL[controlId];
  const out = [];
  for (const t of nec.tablas) {
    if (!carga?.tablas?.[t]) { if (!carga?.cortadas?.[t]) out.push(`falta la tabla ${t}`); }
    else if (carga.faltantesPorTabla?.[t]?.length) out.push(`a la tabla ${t} le faltan las columnas ${carga.faltantesPorTabla[t].join(', ')}`);
  }
  out.push(...motivosCortadas(nec, carga, paquete));
  if (out.length) return out;
  if (nec.meses && !paquete.tieneMes(period)) return [`el acumulado no trae pagos de ${period}`];
  for (const a of nec.archivos || []) {
    if (!(archivos?.[a] || []).length) out.push(`falta el archivo del período: ${ARCHIVOS_FISCAL[a]?.label || a}`);
  }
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
const noCorrio = (period, motivos) => ({ error: `Sin controlar: ${motivos.join('; ')}.`, period });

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
 * El SAC sobre acuerdos no remunerativos (4488), si la fórmula del SAC imponible lo suma: es base de los aportes y no está en el SAC pagado.
 * Cada cliente la tiene escrita distinto, y hay fórmulas que no lo suman en una liquidación final.
 */
function colsSacAcuerdos(p, cSac) {
  const impo = ANCLAS_FISCAL.sac_impo.ids[0], texto = p.textoFormula(impo) ?? '', sumado = (ref) => new RegExp(`\\+\\s*[#@]${ref}\\b`).test(texto);
  return [...new Set([...p.referencias(impo)].filter(ref => ref !== impo && sumado(ref) && /\bs ?a ?c\b.*acuerdo/.test(norm(p.nombreConcepto(ref))) && !/dia|unidad|porc|%/.test(norm(p.nombreConcepto(ref)))).map(ref => p.colConcepto(ref)).filter(c => c && !cSac.includes(c)))].sort();
}

/**
 * Días del semestre para el tope del SAC (`_c03_dias`): todas las fuentes que trae el legajo, en orden, para el
 * semestre del mes y, si no trae ninguna, para el otro (SAC pagado fuera de fecha):
 *   1. en una liquidación final, las unidades de egreso (3811/3821) × 180;
 *   2. la columna de días del semestre (3614/3624);
 *   3. los días de egreso (3814/3824, DIAS_SAC_EGR_1/_2).
 * Si no hay ninguna, los días desde el inicio del semestre (o el alta) hasta la
 * baja del mes, con un máximo de 180.
 *
 * Las unidades van primero porque es lo que usa la fórmula del SAC imponible: en la final hay clientes que dejan la
 * columna de días en 1 (Finadiet, Lowsedo) y con ese día el tope daba casi cero (D-179).
 * `exactos`: los días sin redondear. Hay clientes con el semestre de 181 días (Ford): 31 días son 30,83 de 180.
 *
 * Con el mismo valor en dos o más pagas del mes, los días valen una sola vez: Meta4 los repite enteros en la segunda
 * paga de una liquidación final (12 de 12 casos en paquetes reales de cuatro clientes, 24/12/2026).
 * `repetidos`: en cuántas pagas vinieron y cuánto suman cuando los valores son distintos y pasan de 180 (un semestre
 * no tiene más); `null` si no pasa. Ese caso no apareció nunca: se suma y se avisa.
 */
function fuentesDeDias(p, leg, period) {
  const opciones = [];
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
      [unid, 180, c => `unidades de egreso ${c} x 180`, 'unidades de egreso'],
      [colAncla(p, `dias_sac_${s}`), 1, c => `columna ${c}`, 'columna del semestre'],
      [diasEgr, 1, c => `días de egreso ${c}`, 'días de egreso'],
    ];
    for (const [col, factor, texto, tipo] of fuentes) {
      if (!col || !p.colsRl.has(col)) continue;
      const porPaga = new Map();
      for (const t of p.entradas(leg, period)) {
        const paga = `${t.pago}|${t.imput}`;
        if (t.cols.get(col)) porPaga.set(paga, (porPaga.get(paga) || 0) + t.cols.get(col));
      }
      const valores = [...porPaga.values()].map(x => Math.round(x * 1e4) / 1e4);
      const unaVez = valores.length > 1 && new Set(valores).size === 1;
      const total = unaVez ? valores[0] : p.suma(leg, period, [col]);
      const exacto = Math.round(total * factor * 1e4) / 1e4;
      // las unidades vienen con 4 decimales; un semestre tiene como máximo 180 días
      const suma = factor === 1 ? exacto : Math.round(exacto);
      const v = factor === 1 ? suma : Math.min(suma, DIAS_SEMESTRE);
      if (v > 0) {
        opciones.push({ dias: v, exactos: Math.min(total * factor, DIAS_SEMESTRE), enUnidades: factor !== 1, deEgreso: col === diasEgr, fuente: texto(col) + otro + (unaVez ? `, igual en ${valores.length} pagas del mes: se cuenta una vez` : ''), tipo: tipo + otro,
          repetidos: suma > DIAS_SEMESTRE && valores.length > 1 ? { pagas: valores.length, suma } : null });
      }
    }
    if (opciones.length) return opciones;
  }
  const semIni = `${a}-${sem === 1 ? '01' : '07'}-01`;
  for (const f of p.fases.get(leg) || []) {
    if (!entre(f.baja, primerDia(period), ultimoDia(period))) continue;
    const ini = f.alta && f.alta > semIni ? f.alta : semIni;
    if (f.baja < ini) continue;
    const dias = Math.min(diasEntre(ini, f.baja) + 1, DIAS_SEMESTRE);
    return [{ dias, exactos: dias, enUnidades: false, fuente: `días desde ${ini} hasta la baja del ${f.baja}`, tipo: 'fecha de baja', repetidos: null }];
  }
  return [];
}

/** 'AAAA-1' o 'AAAA-2': el semestre de un mes o de una fecha. */
export const semestreDe = (x) => `${x.slice(0, 4)}-${Number(x.slice(5, 7)) <= 6 ? 1 : 2}`;
export const inicioSemestre = (sem) => `${sem.slice(0, 4)}-${sem.endsWith('1') ? '01' : '07'}`;

/** Alta y baja que valen para el legajo a una fecha: la última que empezó antes. null si no hay (o no vino la tabla). */
const faseA = (p, leg, fecha) => (p.fases.get(leg) || []).filter(f => f.alta && f.alta <= fecha).sort((x, y) => x.alta.localeCompare(y.alta)).at(-1) || null;

/**
 * SAC imponible ya tomado al legajo en los meses anteriores a `period`, desde `desde` ('AAAA-MM'), partido por el
 * semestre al que se imputó: el de `sem` y los demás (un ajuste de otro semestre pagado en éste). No cuenta lo de otra
 * sociedad ni, en un reingreso, lo del ingreso anterior: cada uno tiene su tope. Una devolución no agranda el tope.
 */
export function sacYaTomado(p, leg, period, desde, sem, colImpo, alta = faseA(p, leg, ultimoDia(period))?.alta) {
  let mismo = 0, otro = 0;
  const imputaciones = new Set();
  const soc = p.sociedad.get(leg);
  for (let mes = desde; mes < period; mes = mesMas(mes, 1)) {
    for (const t of p.entradas(leg, mes)) {
      const v = t.cols.get(colImpo);
      if (!v || (soc && t.sociedad && t.sociedad !== soc)) continue;
      const imput = t.imput || t.pago;
      if (semestreDe(imput) !== sem) { otro += v; imputaciones.add(imput.slice(0, 7)); }
      else if (!alta || (t.pago >= alta && ultimoDia(imput.slice(0, 7)) >= alta)) mismo += v;
    }
  }
  return { mismo: Math.max(0, centavos(mismo)), otro: centavos(otro), imputaciones: [...imputaciones].sort() };
}

/**
 * SAC sin días del semestre (un ajuste, o el SAC que se paga con cada quincena) que Meta4 tomó entero: los días que
 * hubo como máximo, desde el inicio del semestre al que se imputa (o el alta) hasta la paga o la baja. Si el SAC, con lo
 * ya tomado en ese semestre, no llega al tope de esos días, es un aviso y no una diferencia: los días siguen faltando.
 * null si no se puede decir (sin fecha de alta, un ajuste del ingreso anterior, otra sociedad en el semestre), y se revisa.
 */
function sinDiasEntero(p, leg, period, cSac, colImpo, sac, impo, topeDelMes) {
  if (!igual(impo, sac, TOL_PESO)) return null;
  const pagas = p.entradas(leg, period).filter(t => cSac.some(c => noCero(t.cols.get(c))));
  const imputs = [...new Set(pagas.map(t => t.imput || t.pago))].sort();
  const [sem, masDeUno] = new Set(imputs.map(semestreDe));
  // En junio y en diciembre el SAC tiene que traer los días.
  if (!sem || masDeUno || ['06', '12'].includes(period.slice(5))) return null;
  const desde = inicioSemestre(sem);
  const ultimaPaga = pagas.map(t => t.pago).sort().at(-1);
  const finSem = [ultimoDia(mesMas(desde, 5)), ultimaPaga].sort()[0];
  const fase = faseA(p, leg, finSem);
  if (!fase || ultimoDia(imputs[0].slice(0, 7)) < fase.alta) return null;
  const soc = p.sociedad.get(leg);
  for (let mes = desde; mes <= period; mes = mesMas(mes, 1)) {
    if ((soc && p.entradas(leg, mes).some(t => t.sociedad && t.sociedad !== soc)) || p.entradasFuera(leg, mes).length) return null;
  }
  const fin = fase.baja && fase.baja < finSem ? fase.baja : finSem;
  // Los meses que el paquete no trae no se ven: ni sus días ni lo que se tomó en ellos entran en la cuenta.
  const ini = [primerDia(desde), fase.alta, primerDia(p.mesesConPagos[0])].sort().at(-1);
  if (fin < ini) return null;
  const deOtro = sem !== semestreDe(period);
  const tope = deOtro ? valorSociedad(p, PARAM_SOCIEDAD.tope, soc, imputs.at(-1)).valor : topeDelMes;
  if (tope === null) return null;
  const dias = Math.min(diasEntre(ini, fin) + 1, DIAS_SEMESTRE);
  const ya = sacYaTomado(p, leg, period, desde, sem, colImpo, fase.alta).mismo;
  // El SAC de junio o de diciembre pagado después no es un ajuste si antes no se tomó nada: también tiene que traer los días.
  if (!ya && imputs.some(i => ['06', '12'].includes(i.slice(5, 7)))) return null;
  const techo = centavos(tope * dias / 360);
  return { entra: ya + sac <= techo + TOL_PESO, dias, ya, techo, imput: [...new Set(imputs.map(i => i.slice(0, 7)))].join(', '), deOtro };
}

/**
 * 03 de la v3. Para cada legajo con SAC pagado en el mes: base esperada = el
 * menor entre el SAC pagado y tope × días del semestre / 360 menos lo ya tomado en el semestre. Si la base tiene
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
      sinMovimientos: !esMesDeSac(period),
      sinDato: `no hay SAC pagado en el mes (${txtSac} en cero para todos).` };
  }
  const m = Number(period.slice(5));
  const claveDias = m <= 6 ? 'dias_sac_1' : 'dias_sac_2';
  const colImpo = colAncla(p, 'sac_impo');
  const faltan = (colImpo ? [claveDias] : ['jub_sac', 'ley_sac', 'os_sac', claveDias]).filter(k => !colAncla(p, k));
  if (faltan.length) return noCorrio(period, faltan.map(k => faltaAncla(p, k)));

  const filas = [];
  const porFuente = new Map();
  const cAcuerdos = colImpo ? colsSacAcuerdos(p, cSac) : [];
  let conAcuerdos = 0, sinAcuerdos = 0;
  /**
   * Los días del semestre vienen distintos en dos pagas y suman más de 180: el tope se calculó con más días que los de un
   * semestre, así que ni la coincidencia ni la diferencia valen. No se corrige la cuenta: se avisa, a confirmar.
   */
  const avisarDiasRepetidos = (fila, repetidos, ya = 0, deBase = fila.sac) => {
    if (!repetidos) return;
    const con180 = Math.min(deBase, Math.max(0, centavos(fila.tope * DIAS_SEMESTRE / 360 - ya)));
    Object.assign(fila, { ...(fila.alerta ? {} : { aviso: true }), diasRepetidos: true, sugerencia: null,
      obs: `${fila.obs ? `${fila.obs} ` : ''}A confirmar: los días del semestre vienen en ${repetidos.pagas} pagas del mes y suman ${cant(repetidos.suma)}, más de los 180 de un semestre. `
        + `Si alguno de esos valores está de más, el tope quedó más alto de lo que corresponde: con 180 días la base esperada sería ${pesos(con180)}${fila.baseM4 === null ? '' : ` y Meta4 tomó ${pesos(fila.baseM4)}`}.` });
  };
  /**
   * La paga trae los días en más de una columna, no coinciden y el tope cambia según cuál valga: aunque la base de Meta4
   * salga de una, se avisa. La columna en 1 de una final no cuenta: es un relleno (Finadiet, Lowsedo). Un día entre
   * las unidades y los días tampoco: es el semestre de 181. Y con las unidades no se miran los días de egreso, que en DLA y
   * Carrier son los de una parte del semestre (30 en una baja de octubre) y Meta4 no los usa para el tope.
   */
  const avisarDiasDistintos = (fila, elegida, opciones, baseCon) => {
    const otras = opciones.filter(o => o !== elegida && o.dias > 1 && !(elegida.enUnidades && o.deEgreso) && (o.enUnidades === elegida.enUnidades || Math.abs(o.dias - fila.dias) > 1) && !igual(baseCon(o.dias), fila.baseEsp, Math.max(TOL_PESO, fila.tope / 2 * REDONDEO_UNIDADES)));
    if (fila.alerta || !otras.length) return;
    Object.assign(fila, { aviso: true, diasDistintos: true, sugerencia: null,
      obs: `A confirmar: Meta4 topeó con ${cant(fila.dias)} días (${elegida.fuente}) y la paga también trae ${otras.map(o => `${cant(o.dias)} (${o.fuente})`).join(' y ')}. `
        + `Con ${otras.length === 1 ? 'esos días' : 'los primeros'} la base sería ${pesos(baseCon(otras[0].dias))}${fila.baseM4 === null ? ` y no ${pesos(fila.baseEsp)}` : ` y Meta4 tomó ${pesos(fila.baseM4)}`}.` });
  };
  for (const l of legs) {
    const soc = p.sociedad.get(l);
    const { valor: tope, nota } = valorSociedad(p, PARAM_SOCIEDAD.tope, soc, p.fechaPago(l, period));
    if (tope === null) return noCorrio(period, [`tope de aportes: ${nota}`]);
    const sac = centavos(p.suma(l, period, cSac));
    // v3: en una liquidación final los días van en la columna de egreso (o salen de la fecha de baja)
    const opciones = fuentesDeDias(p, l, period);
    const impo = colImpo ? centavos(p.suma(l, period, [colImpo])) : null;
    if (!opciones.length) {
      const fila = { legajo: l, sac, dias: null, fuente: '', tope, baseEsp: null, baseM4: impo, dif: null, alerta: false, sugerencia: null, obs: '' };
      filas.push(fila);
      const x = colImpo ? sinDiasEntero(p, l, period, cSac, colImpo, sac, impo, tope) : null;
      if (x?.entra) {
        porFuente.set('sin días, no llega al tope', (porFuente.get('sin días, no llega al tope') || 0) + 1);
        Object.assign(fila, { baseEsp: sac, dif: centavos(impo - sac), fuente: 'sin días cargados', aviso: true, sinDias: true, sugerencia: 'explicado',
          obs: `SAC ${pesos(sac)} sin días del semestre, imputado a ${x.imput}. Meta4 lo tomó entero, y ${x.ya ? `con ${pesos(x.ya)} ya tomado ` : ''}no llega al tope de ${pesos(x.techo)} de los ${x.dias} días corridos. Con una licencia sin goce el tope sería menor.` });
        continue;
      }
      Object.assign(fila, { alerta: true,
        obs: `SAC ${pesos(sac)} sin días del semestre: vacías la columna ${colAncla(p, claveDias)}, las de días de egreso y no hay baja en el mes.`
          + (x ? ` Imputado a ${x.imput}, Meta4 lo tomó entero; con ${pesos(x.ya)} ya tomado en ese semestre pasa el tope de ${pesos(x.techo)} (${x.dias} días).`
            + `${x.deOtro ? ' Confirmar si el ajuste de un semestre anterior se topea con ese semestre o con el que se paga.' : ''}` : '') });
      continue;
    }
    const ya = colImpo ? sacYaTomado(p, l, period, inicioSemestre(semestreDe(period)), semestreDe(period), colImpo) : { mismo: 0, otro: 0, imputaciones: [] };
    const acuerdos = cAcuerdos.length ? centavos(p.suma(l, period, cAcuerdos)) : 0;
    let deBase = sac;
    const baseCon = (dias, tomado) => Math.min(deBase, Math.max(0, centavos(tope * dias / 360 - tomado)));
    const cierra = (dias, margen, tomado = ya.mismo) => igual(impo, baseCon(dias, tomado), Math.max(TOL_PESO, tope / 2 * margen));
    // Vale la primera fuente; si la base de Meta4 no sale de ella y sí de otra que también trae la paga, vale esa.
    let elegida = opciones[0], dias = elegida.dias;
    // Con SAC sobre acuerdos, vale con él o sin él: según la fórmula, entra en la paga normal y no en la final.
    for (const v of acuerdos > TOL_PESO ? [sac, centavos(sac + acuerdos)] : [sac]) {
      deBase = v;
      const cual = colImpo ? opciones.flatMap(o => [[o, o.dias, REDONDEO_DIAS], ...(o.enUnidades ? [[o, o.exactos, REDONDEO_UNIDADES]] : [])]).find(([, d, margen]) => cierra(d, margen)) : null;
      if (cual) { [elegida, dias] = cual; break; }
      deBase = sac;
    }
    if (deBase !== sac) conAcuerdos++;
    else if (acuerdos > TOL_PESO && centavos(tope * dias / 360 - ya.mismo) > sac + TOL_PESO) sinAcuerdos++;   // en el tope no se nota si entró o no
    const { fuente, tipo, repetidos } = elegida;
    const fila = { legajo: l, sac, dias: Math.round(dias * 100) / 100, fuente, tope, baseEsp: null, baseM4: null, dif: null, alerta: false, sugerencia: null, obs: '' };
    filas.push(fila);
    porFuente.set(tipo, (porFuente.get(tipo) || 0) + 1);
    const baseEsp = baseCon(dias, ya.mismo);
    fila.baseEsp = baseEsp;
    if (colImpo) {
      fila.baseM4 = impo;
      fila.dif = centavos(impo - baseEsp);
      const margen = elegida.enUnidades && dias === elegida.exactos ? REDONDEO_UNIDADES : REDONDEO_DIAS;
      if (!cierra(dias, margen)) {
        // El tope de este semestre, gastado en parte por un ajuste de otro que se pagó en éste: el criterio lo define una persona.
        const porOtro = ya.otro && opciones.some(o => cierra(o.dias, REDONDEO_DIAS, ya.mismo + ya.otro) || (o.enUnidades && cierra(o.exactos, REDONDEO_UNIDADES, ya.mismo + ya.otro)));
        Object.assign(fila, { alerta: true, sugerencia: porOtro ? null : 'real',
          obs: `SAC ${pesos(sac)}, ${cant(fila.dias)} días (${fuente}), tope ${pesos(tope)}: base del SAC esperada ${pesos(baseEsp)} y Meta4 tomó ${pesos(impo)} (columna ${colImpo}).`
            + (ya.mismo ? ` Ya se habían tomado ${pesos(ya.mismo)} en el semestre.` : '')
            + (porOtro ? ` Cierra si al tope se le descuentan ${pesos(ya.otro)} de un ajuste de ${ya.imputaciones.join(' y ')} pagado en este semestre: Meta4 topea por lo pagado en el semestre. Confirmar si es el criterio.` : '') });
      }
      avisarDiasRepetidos(fila, repetidos, ya.mismo, deBase);
      if (!repetidos) avisarDiasDistintos(fila, elegida, opciones, d => baseCon(d, ya.mismo));
      const topeDias = centavos(tope * dias / 360);
      if (!fila.alerta && !fila.aviso && ya.mismo > topeDias + TOL_PESO) {
        Object.assign(fila, { aviso: true, yaPasado: true, sugerencia: null,
          obs: `A confirmar: antes de este mes ya se habían tomado ${pesos(ya.mismo)} en el semestre, más que el tope de ${pesos(topeDias)} (${cant(fila.dias)} días). Este mes Meta4 tomó ${pesos(impo)}.` });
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
        obs: `SAC ${pesos(sac)}, ${cant(fila.dias)} días (${fuente}), tope ${pesos(tope)}, base esperada ${pesos(baseEsp)}. Aportes SAC liquidados `
          + `${pesos(real.jub)} / ${pesos(real.ley)} / ${pesos(real.os)}; esperados ${pesos(esp.jub)} / ${pesos(esp.ley)} / ${pesos(esp.os)}.` });
    }
    avisarDiasRepetidos(fila, repetidos);
    if (!repetidos) avisarDiasDistintos(fila, elegida, opciones, d => baseCon(d, 0));
  }
  const notas = contexto(p);
  notas.push(colImpo
    ? `SAC pagado: ${txtSac}. Base esperada = menor entre SAC pagado y tope × días del semestre / 360 menos el SAC ya tomado en pagas anteriores del semestre, contra ${colImpo} (concepto 5820). Los aportes sobre el SAC se controlan en el 02, dentro del total de cada aporte. Tolerancia de 1 peso.`
    : `SAC pagado: ${txtSac}. Base = menor entre SAC pagado y tope × días del semestre / 360; aportes de las columnas de SAC (4992 a 4994). Tolerancia de 1 peso.`);
  if (conAcuerdos + sinAcuerdos) notas.push(`SAC sobre acuerdos no remunerativos (${cAcuerdos.join('+')}): la fórmula del SAC imponible lo suma. La base de Meta4 lo incluye en ${plural(conAcuerdos, 'legajo', 'legajos')}${sinAcuerdos ? ` y en ${sinAcuerdos} no: hay fórmulas que no lo suman en una liquidación final` : ''}.`);
  notas.push('Días del semestre: en liquidaciones finales, unidades de egreso (3811/3821) × 180 como en la fórmula del SAC imponible; si no, la columna del semestre '
    + 'o los días de egreso (DIAS_SAC_EGR_1/_2); después lo mismo del otro semestre; si no hay nada, desde el inicio del semestre hasta la baja (máximo 180). Los días que vienen iguales en dos o más pagas del mes se cuentan una vez. Fuera de junio y diciembre, un SAC sin días que Meta4 tomó entero sale como aviso si, con lo ya tomado, no llega al tope de los días corridos. '
    + `Legajos por fuente: ${[...porFuente].sort().map(([k, n]) => `${k} ${n}`).join(', ') || 'ninguno'}.`);
  const conDiasRepetidos = filas.filter(f => f.diasRepetidos).length, conDiasDistintos = filas.filter(f => f.diasDistintos).length, conSinDias = filas.filter(f => f.sinDias).length,
    conYaPasado = filas.filter(f => f.yaPasado).length;
  const fueraDeLegajo = [
    ...(conDiasRepetidos ? [`${plural(conDiasRepetidos, 'legajo con días del semestre distintos', 'legajos con días del semestre distintos')} en dos o más pagas del mes (suman más de 180): a confirmar, el tope puede estar mal calculado`] : []),
    ...(conDiasDistintos ? [`${plural(conDiasDistintos, 'legajo con días de SAC que no coinciden', 'legajos con días de SAC que no coinciden')} entre una columna y otra: a confirmar con cuál va el tope`] : []),
    ...(conYaPasado ? [`${plural(conYaPasado, 'legajo que ya había', 'legajos que ya habían')} pasado el tope del SAC del semestre en un mes anterior`] : []),
    ...(conSinDias ? [`${plural(conSinDias, 'legajo con SAC sin días del semestre que no llega', 'legajos con SAC sin días del semestre que no llegan')} al tope de los días corridos`] : []),
  ];
  return { ...base, filas, notas, conBaseMeta4: !!colImpo, legajosAlerta: legajosDeFilas(filas),
    // Con días que se contradicen o suman más de 180 la coincidencia no prueba nada: el control no sale verde.
    ...(fueraDeLegajo.length ? { fueraDeLegajo } : {}),
    conteos: { evaluados: legs.length, alertas: filas.filter(f => f.alerta).length } };
}

// ── 13 y 14: el F.572 de ARCA contra lo importado (criterio del Control IG) ─

/** Textos de cada caso: los mismos en el 13 y en el 14, para que un filtro diga lo mismo en los dos. */
const T_SIR = {
  cambio: 'Cambió desde el mes anterior',
  presVieja: 'Importó una presentación vieja',
  posterior: 'Posterior a la importación: reimportar',
  faltaUltima: 'Falta importar la última presentación',
  retrocedio: 'La importación retrocedió respecto de la anterior',
  mismoDia: 'Posible rectificación del mismo día',
  importe: 'Importe distinto',
  noDeducible: 'No se deduce este año',
  deduccionesConB: 'Meta4 tiene deducciones de alguien que eligió otro agente',
  sinCorrespondencia: 'Tipo de deducción sin correspondencia',
  columnaSinRubro: 'Columna de Meta4 sin rubro medido',
  noImportado: 'No quedó importado',
  noImportadoBaja: 'No quedó importado (tiene baja)',
  sinPresentacion: 'Sin presentación en el ZIP',
  cuilDesconocido: 'CUIL que no está en Meta4',
  otroAgente: 'Eligió otro agente de retención (sección B)',
  otraImportacion: 'Meta4 tiene otra importación en otra empresa',
  importacionRepetida: 'Dos importaciones con la misma fecha: no se sabe cuál vale',
  zipViejo: 'El ZIP es más viejo que la importación',
  masNueva: 'Meta4 tiene una presentación más nueva que el ZIP',
  presDistintas: 'Presentaciones distintas: no se compara',
  noAplica: 'No aplica: falta la tabla o la columna',
  numero: 'Quedó el número de ARCA, no la letra',
  cargaNoImportada: 'Carga no importada',
  cargaDeMas: 'Carga en Meta4 que no está en el XML',
  cargaDistinta: 'Carga distinta',
  coincide: 'Coincide',
};

const round2 = (v) => Math.round(v * 100) / 100;
/** Importe de una tabla del SIRADIG; vacío o ilegible = null (no es cero). */
const numSir = (v) => numPaquete(v);
/** ¿Las dos cifras son la misma, a un peso? (D-036 del Control IG: es una copia, no una medición con margen). */
const estadoPlata = (dif) => (Math.abs(dif) <= TOL_PESO + EPS ? 'ok' : 'dif');

/** Filas de una tabla del SIRADIG por legajo, sólo del año controlado (si la tabla trae ANIO). */
function importadoPorLegajo(p, tabla, anio) {
  const out = new Map();
  for (const r of p.tablas[tabla] || []) {
    if (txt(r.ANIO) && txt(r.ANIO).split('.')[0] !== String(anio)) continue;
    const l = p.keyFn(r.ID_EMPLEADO);
    if (!out.has(l)) out.set(l, []);
    out.get(l).push(r);
  }
  return out;
}

/**
 * La fila importada más nueva por fecha de proceso (y, si empatan, por la de
 * presentación): la tabla puede traer más de una importación del mismo legajo y
 * la que vale es la última, venga en el orden que venga. `dudosa`: hay otra con
 * las mismas dos fechas y otros importes, y no se puede saber cuál vale.
 */
function ultimaImportacion(filas) {
  const orden = (r) => `${txt(r.FEC_PROCESO)}|${txt(r.FEC_ULT_PRES)}`;
  const xs = [...filas].sort((a, b) => (orden(a) < orden(b) ? 1 : orden(a) > orden(b) ? -1 : 0));
  const importes = (r) => [...Object.values(RUBROS_SIRADIG).flatMap(x => x.cols), ...COLS_SIN_RUBRO].map(c => numSir(r[c]) || 0).join('|') + JSON.stringify(r.SIN_RUBRO || '');
  return { row: xs[0] || null, varias: xs.length > 1, dudosa: xs.some(r => orden(r) === orden(xs[0]) && importes(r) !== importes(xs[0])) };
}

const fechaMax = (filas, col) => (filas || []).map(r => fechaPaquete(r[col])).filter(Boolean).sort().pop() || null;
const empresaSir = (r) => txt(r.ID_EMPRESA);

/**
 * El cruce que comparten el 13 y el 14: quién presentó el F.572 (ZIP de ARCA)
 * contra quién tiene el SIRADIG importado en Meta4, persona por persona.
 *
 * La identidad es el CUIL (tabla `empleados` del paquete: legajo ↔ CUIL). Con
 * empresas elegidas en la pantalla entran sólo los legajos que estuvieron en
 * ellas según `hist_empresas` (no se usa el ID_EMPRESA de las tablas del
 * SIRADIG para decidir de qué empresa es el legajo).
 *
 * Devuelve { zip, personas, ... }. Cada persona:
 *   · tipo 'A': presentó como agente este empleador y tiene algo importado
 *     (`m`: sus filas de deducciones, familiares y otros empleos; `pres`: la
 *     comparación de fechas, con `motivoSin` si no se puede comparar);
 *   · 'A_sin_importar': presentó y Meta4 no tiene nada (`activo`: sin baja al cierre);
 *   · 'B': eligió otro agente de retención;
 *   · 'solo_meta4': tiene el SIRADIG importado y no está en el ZIP;
 *   · 'cuil_desconocido': el ZIP trae un CUIL que no es de ningún legajo (legajo null).
 */
const cacheCruce = new WeakMap();
function cruceSiradig(mapping) {
  const { paquete: p, period } = mapping;
  const lista = mapping.archivos?.siradig || [];
  if (cacheCruce.get(p)?.lista === lista && cacheCruce.get(p)?.period === period) return cacheCruce.get(p).cruce;
  const anio = Number(period.slice(0, 4));
  const zip = presentacionesDelZip(lista, anio);
  const enAlcance = (l) => !p.empresasSel.length || (p.histEmp.get(l) || []).some(h => p.empresasSel.includes(h.empresa));

  const ded = importadoPorLegajo(p, 'siradig_deducciones', anio);
  const fam = importadoPorLegajo(p, 'siradig_familiares', anio);
  const hayOtros = usable(mapping, 'siradig_retenciones');
  const oe = hayOtros ? importadoPorLegajo(p, 'siradig_retenciones', anio) : new Map();
  const hayAnterior = usable(mapping, 'siradig_anterior');
  const anterior = new Map();   // legajo → fecha de presentación de la importación anterior
  if (hayAnterior) {
    for (const [l, filas] of importadoPorLegajo(p, 'siradig_anterior', anio)) {
      const f = fechaMax(filas, 'FEC_ULT_PRES');
      if (f) anterior.set(l, f);
    }
  }

  // Legajo ↔ CUIL: la tabla de empleados; para un legajo que no está ahí, el CUIL de su propia fila del SIRADIG.
  const cuilDe = new Map(), legajosDe = new Map();
  const anotar = (l, cuil) => {
    if (!cuil || cuilDe.has(l)) return;
    cuilDe.set(l, cuil);
    if (!legajosDe.has(cuil)) legajosDe.set(cuil, []);
    legajosDe.get(cuil).push(l);
  };
  for (const r of p.tablas.empleados || []) anotar(p.keyFn(r.ID_EMPLEADO), onlyDigits(r.CUIL));
  for (const t of [ded, fam, oe]) for (const [l, filas] of t) anotar(l, onlyDigits(filas[0].CUIL));

  const filasDe = (l) => ({ ded: ded.get(l) || [], fam: fam.get(l) || [], oe: oe.get(l) || [] });
  const tiene = (m) => m.ded.length + m.fam.length + m.oe.length > 0;
  const finMes = ultimoDia(period);
  const hayFases = !!p.tablas.fases_alta;
  // "Activo" = sin baja registrada al cierre del período. Sin la tabla de altas y bajas no se sabe: cuenta como activo.
  const activo = (l) => !hayFases || !(p.fases.get(l) || []).length || (p.fases.get(l) || []).some(f => !f.baja || f.baja > finMes);
  const liquidados = new Set(p.liquidados(period));

  /**
   * Un cedido puede tener dos importaciones, una por cada empresa del SIRADIG
   * (columna ID_EMPRESA de la tabla). Se compara contra la de la empresa
   * elegida en la pantalla si es una sola; si no, contra la más reciente. La
   * otra se avisa.
   */
  const elegirImportacion = (m) => {
    const grupos = new Map();
    for (const r of [...m.ded, ...m.fam, ...m.oe]) {
      const k = empresaSir(r), f = txt(r.FEC_PROCESO);
      if (!grupos.has(k) || f > grupos.get(k)) grupos.set(k, f);
    }
    if (grupos.size < 2) return { m, otra: false };
    const unica = p.empresasSel.length === 1 ? p.empresasSel[0] : null;
    const elegida = unica !== null && grupos.has(unica) ? unica
      : [...grupos].sort((a, b) => (b[1] < a[1] ? -1 : b[1] > a[1] ? 1 : 0))[0][0];
    const deEsa = (r) => empresaSir(r) === elegida;
    return { m: { ded: m.ded.filter(deEsa), fam: m.fam.filter(deEsa), oe: m.oe.filter(deEsa) }, otra: true };
  };

  /** La presentación del XML contra la que quedó importada: mismo criterio de fechas del Control 1. */
  const compararFechas = (l, x, m) => {
    const todas = [...m.ded, ...m.oe, ...m.fam];
    const fm = fechaMax(todas, 'FEC_ULT_PRES'), fp = fechaMax(todas, 'FEC_PROCESO');
    const fa = anterior.get(l) || null;
    const out = { importada: fm, procesada: fp, retrocedio: !!(fm && fa && fa > fm), anterior: fa, igual: false, motivoSin: null, estado: 'ok', obs: '' };
    if (!x.date || !fm) Object.assign(out, { estado: 'sin', obs: T_SIR.noAplica });
    else if (x.date === fm) out.igual = true;
    else if (x.date > fm) Object.assign(out, { estado: 'dif', obs: !todas.some(r => 'FEC_PROCESO' in r) ? T_SIR.faltaUltima : fp && x.date > fp ? T_SIR.posterior : T_SIR.presVieja });
    else Object.assign(out, { estado: 'sin', obs: x.zipDate && fp && x.zipDate < fp ? T_SIR.zipViejo : T_SIR.masNueva, motivoSin: T_SIR.presDistintas });
    return out;
  };

  const personas = [];
  const consumido = new Set();
  // Primero las secciones A y después las B, como el Control 1.
  for (const seccion of ['A', 'B']) {
    for (const [cuil, x] of zip.porCuil) {
      if (x.section !== seccion) continue;
      const candidatos = (legajosDe.get(cuil) || []).filter(enAlcance);
      if (!candidatos.length) {
        // Con empresas elegidas, un CUIL que sí es de la base pero de otra empresa no es "desconocido": no entra al control.
        if ((legajosDe.get(cuil) || []).length) continue;
        personas.push({ tipo: 'cuil_desconocido', legajo: null, cuil, x });
        continue;
      }
      // Si el CUIL tiene más de un legajo: el que tiene la importación más nueva; si ninguno, el liquidado en el mes.
      const conFilas = candidatos.filter(l => tiene(filasDe(l)))
        .sort((a, b) => String(fechaMax([...filasDe(b).ded, ...filasDe(b).fam, ...filasDe(b).oe], 'FEC_PROCESO')).localeCompare(String(fechaMax([...filasDe(a).ded, ...filasDe(a).fam, ...filasDe(a).oe], 'FEC_PROCESO'))));
      const legajo = conFilas[0] || candidatos.find(l => liquidados.has(l)) || candidatos[candidatos.length - 1];
      for (const l of candidatos) consumido.add(l);
      const base = { legajo, cuil, x, duplicado: x.notices.includes(AVISOS_XML.duplicado) };
      const bruto = filasDe(legajo);
      if (seccion === 'B') { personas.push({ ...base, tipo: 'B', m: bruto }); continue; }
      if (!tiene(bruto)) { personas.push({ ...base, tipo: 'A_sin_importar', activo: activo(legajo) }); continue; }
      const { m, otra } = elegirImportacion(bruto);
      personas.push({ ...base, tipo: 'A', m, otraImportacion: otra, pres: compararFechas(legajo, x, m) });
    }
  }
  // Lo importado en Meta4 que no está en ningún ZIP.
  const conImportacion = new Set([...ded.keys(), ...fam.keys(), ...oe.keys()]);
  for (const l of [...conImportacion].sort()) {
    if (consumido.has(l) || !enAlcance(l)) continue;
    const m = filasDe(l);
    const fm = fechaMax([...m.ded, ...m.oe, ...m.fam], 'FEC_ULT_PRES'), fa = anterior.get(l) || null;
    personas.push({ tipo: 'solo_meta4', legajo: l, cuil: cuilDe.get(l) || null, x: null, m,
      pres: { importada: fm, anterior: fa, retrocedio: !!(fm && fa && fa > fm) } });
  }
  const cruce = { anio, zip, personas, cuilDe, hayOtros, hayAnterior, hayFases };
  cacheCruce.set(p, { lista, period, cruce });
  return cruce;
}

const NO_SE_PUDO_LEER = 'No se pudo leer:';
/** Notas comunes al 13 y al 14 sobre lo que se leyó del ZIP, y lo que quedó fuera de la cuenta de legajos. */
function notasDelZip(cruce, notas, fueraDeLegajo) {
  const { zip, anio } = cruce;
  notas.push(`${plural(zip.leidos, 'ZIP del F.572 leído', 'ZIP del F.572 leídos')}, con ${plural(zip.xmls, 'presentación', 'presentaciones')}; `
    + `quedó una por empleado, la de número más alto (${plural(zip.porCuil.size, 'empleado', 'empleados')}).`);
  if (zip.otroAnio) notas.push(`${plural(zip.otroAnio, 'presentación del ZIP es', 'presentaciones del ZIP son')} de otro año y no se ${zip.otroAnio === 1 ? 'compara' : 'comparan'} (se controla ${anio}).`);
  if (zip.duplicados) notas.push(`${plural(zip.duplicados, 'empleado venía', 'empleados venían')} con dos presentaciones distintas en los ZIP: quedó la más nueva.`);
  if (zip.sinFecha) notas.push(`${plural(zip.sinFecha, 'ZIP no trae', 'ZIP no traen')} la fecha en que se bajó de ARCA: no se puede saber si es más viejo que la importación.`);
  if (zip.errores.length) {
    fueraDeLegajo.push(`${plural(zip.errores.length, 'archivo del F.572 que no se pudo leer', 'archivos del F.572 que no se pudieron leer')}`);
    notas.push(`${NO_SE_PUDO_LEER} ${zip.errores.join('; ')}.`);
  }
}

const textoPres = (x) => `nro ${x.number === null ? '?' : x.number} · ${x.date || '[FALTA]'}`;

// ── 13 SIRADIG: deducciones ──────────────────────────────────────────────────

/**
 * 13 = Control 1 del Control IG (decisión de Guille, 05/12/2026): lo que el
 * empleado declaró en el F.572 (ZIP de ARCA) contra lo que quedó importado en
 * Meta4 (`siradig_deducciones`). Mide la importación, no lo que Ganancias tomó.
 *   · La presentación: la fecha del XML contra la importada (FEC_ULT_PRES) y la
 *     de proceso (FEC_PROCESO): reimportar, importó una vieja, o ZIP más viejo
 *     que la importación (sin comparar).
 *   · Cada rubro, total del año contra total del año, a un peso.
 *   · Otros empleos (ganancia bruta, SAC y retención), si el paquete trae la tabla.
 *   · Quién está de un solo lado.
 * Las cargas de familia las mira el 14.
 */
function runM4pSiradigCalculo(_primaryRows, _tabRows, mapping) {
  const e = sinPaquete(mapping); if (e) return e;
  const { paquete: p, period } = mapping;
  const motivos = motivosDe('m4p_siradig', mapping);
  if (motivos.length) return noCorrio(period, motivos);

  const cruce = cruceSiradig(mapping);
  const { anio, zip, personas } = cruce;
  if (!zip.leidos) return noCorrio(period, [`no se pudo abrir ningún ZIP del F.572 (${zip.errores.join('; ')})`]);
  const noDed = NO_DEDUCIBLE_POR_ANIO[anio] || null;
  const base = { controlId: 'm4p_siradig', period, parametrosCliente: [] };
  const notas = contexto(p);
  const fueraDeLegajo = [];
  notasDelZip(cruce, notas, fueraDeLegajo);
  if (!personas.length) {
    return { ...base, filas: [], notas, conteos: { evaluados: 0, alertas: 0 }, ...(fueraDeLegajo.length ? { fueraDeLegajo } : {}),
      sinMovimientos: true,
      sinDato: `nadie presentó el F.572 de ${anio} en los ZIP cargados ni tiene el SIRADIG importado en Meta4.` };
  }

  let sinAnterior = 0;
  const cambiosDe = (cuil, x) => {
    if (!zip.anterior || x.zipDate === null || x.zipDate <= zip.anterior.fecha) return [];
    const antes = zip.anterior.porCuil.get(cuil);
    if (antes) return cambiosEntrePresentaciones(antes, x);
    // No está en la bajada anterior: si es la primera del año y la hizo después, es nueva; si no, falta la que había y no se inventa el cambio.
    if (x.number === 1 && x.date > zip.anterior.fecha) return ['es su primera presentación del año'];
    sinAnterior++;
    return [];
  };
  const filas = [], declarado = {};   // legajo → lo que declaró, renglón por renglón, coincida o no
  const cuenta = { coinciden: 0, conDiferencia: 0, sinComparar: 0, unSoloLado: 0, otroAgente: 0, variasImportaciones: 0 };
  for (const P of personas) {
    const x = P.x;
    const comun = { legajo: P.legajo ?? '', presentacion: x ? textoPres(x) : null, importada: P.pres?.importada ?? null, sugerencia: null };
    const propias = [], suyo = [];
    const fila = (caso, extra = {}) => propias.push({ ...comun, caso, rubro: null, arca: null, meta4: null, dif: null, alerta: false, obs: '', ...extra });
    const dif = (caso, obs, extra = {}) => fila(caso, { alerta: true, obs, ...extra });
    const sin = (caso, obs, extra = {}) => fila(caso, { alerta: true, sinComparar: true, obs: `Sin comparar. ${obs}`, ...extra });
    const aviso = (caso, obs, extra = {}) => fila(caso, { aviso: true, obs, ...extra });

    if (P.tipo === 'cuil_desconocido') {
      // No tiene legajo: va fuera de la cuenta de legajos y no deja el control en verde.
      filas.push({ ...comun, quien: `CUIL ${P.cuil}`, caso: T_SIR.cuilDesconocido, rubro: null, arca: null, meta4: null, dif: null, alerta: true,
        obs: `El ZIP trae la presentación ${textoPres(x)} de un CUIL que no es de ningún legajo de la tabla de empleados del paquete.` });
      continue;
    }
    // Contra la bajada del mes anterior, si está: qué cambió en su declaración. Es para validar la novedad, no un error.
    const cambios = x ? cambiosDe(P.cuil, x) : [];
    if (cambios.length) aviso(T_SIR.cambio, `Cambió contra el F.572 bajado el ${zip.anterior.fecha}: ${cambios.join('; ')}.`, { rubro: 'Cambios del mes' });
    // Con la bajada del mes anterior cargada es lo esperable que venga dos veces: lo que importa ya lo dice el aviso de arriba.
    if (P.duplicado && !zip.anterior?.porCuil.has(P.cuil)) aviso(AVISOS_XML.duplicado, 'Venía con dos presentaciones distintas en los ZIP: se comparó la de número más alto.');

    if (P.tipo === 'solo_meta4') {
      cuenta.unSoloLado++;
      if (P.pres.retrocedio) dif(T_SIR.retrocedio, `La presentación importada es del ${P.pres.importada} y la de la importación anterior era del ${P.pres.anterior}.`);
      dif(T_SIR.sinPresentacion, `Tiene el SIRADIG importado en Meta4 (presentación del ${P.pres.importada || '[FALTA]'}) y no está en ningún ZIP cargado: ¿falta una bajada?`);
    } else if (P.tipo === 'A_sin_importar') {
      cuenta.unSoloLado++;
      if (P.activo) dif(T_SIR.noImportado, `Presentó el F.572 (${textoPres(x)}) y Meta4 no tiene nada importado de ${anio}: revisar la bajada.`);
      else aviso(T_SIR.noImportadoBaja, `Presentó el F.572 (${textoPres(x)}), tiene baja y Meta4 no tiene nada importado de ${anio}.`);
    } else if (P.tipo === 'B') {
      cuenta.otroAgente++;
      const conPlata = P.m.ded.some(r => Object.values(RUBROS_SIRADIG).some(rub => rub.cols.some(c => noCero(numSir(r[c])))));
      if (conPlata) dif(T_SIR.deduccionesConB, 'Eligió a otro empleador como agente de retención y Meta4 igual le tiene deducciones importadas.', { arca: 'eligió otro agente', meta4: 'tiene deducciones importadas' });
      else aviso(T_SIR.otroAgente, 'Eligió a otro empleador como agente de retención: acá no hay deducciones que tomar.');
    } else {
      const { m, pres } = P;
      if (P.otraImportacion) aviso(T_SIR.otraImportacion, 'Tiene además otra importación en otra empresa, con otra presentación: se comparó una sola (la de la empresa elegida o la más reciente).');
      if (pres.retrocedio) dif(T_SIR.retrocedio, `La presentación importada es del ${pres.importada} y la de la importación anterior era del ${pres.anterior}.`);
      // La presentación
      const cmpPres = { rubro: 'Presentación', arca: textoPres(x), meta4: pres.importada };
      suyo.push(['Presentación', textoPres(x), pres.importada]);
      if (pres.estado === 'dif') {
        dif(pres.obs, pres.obs === T_SIR.faltaUltima
          ? `El ZIP trae la presentación del ${x.date} y Meta4 quedó con la del ${pres.importada}. Falta importar la última.`
          : pres.obs === T_SIR.posterior
          ? `El empleado presentó el ${x.date}, después de la importación (procesada el ${pres.procesada}): Meta4 quedó con la del ${pres.importada}. Falta reimportar.`
          : `El ZIP trae la presentación del ${x.date} y Meta4 quedó con la del ${pres.importada}, aunque se importó después (${pres.procesada || '[FALTA: fecha de proceso]'}).`, cmpPres);
      } else if (pres.estado === 'sin') {
        sin(pres.obs, pres.obs === T_SIR.noAplica
          ? `Falta la fecha de presentación ${x.date ? 'en lo importado' : 'en el XML'}: no se sabe si es la misma presentación.`
          : pres.obs === T_SIR.zipViejo
            ? `Meta4 tiene la presentación del ${pres.importada} y el ZIP (bajado el ${x.zipDate}) trae la del ${x.date}: el ZIP es anterior a la importación del ${pres.procesada}. Hay que conseguir la bajada que se usó.`
            : `Meta4 tiene la presentación del ${pres.importada} y el ZIP trae la del ${x.date}, más vieja. Hay que conseguir la bajada que se usó.`, cmpPres);
      }
      // Los rubros: total del año de cada tipo contra la suma de sus columnas.
      const tot = totalByType(x), { row, varias, dudosa } = ultimaImportacion(m.ded);
      if (varias) cuenta.variasImportaciones++;
      if (dudosa) {
        sin(T_SIR.importacionRepetida, `Meta4 tiene ${m.ded.length} filas de deducciones de ${anio} para el legajo y las más nuevas tienen la misma fecha: no se sabe cuál vale. Los importes se compararon contra una de ellas.`);
      }
      const noDedAviso = new Set();
      for (const [tipo, rub] of Object.entries(RUBROS_SIRADIG)) {
        const vx = tot[tipo] || 0;
        const faltaCol = row ? rub.cols.find(c => !(c in row)) : null;
        const vm = row ? round2(rub.cols.reduce((a, c) => a + (numSir(row[c]) || 0), 0)) : null;
        if (!noCero(vx) && !noCero(vm)) continue;
        const nombre = `${rub.nombre} (tipo ${tipo})`;
        const datos = { rubro: nombre, arca: vx, meta4: vm, importe: null };
        suyo.push([nombre, vx, faltaCol ? null : vm]);
        if (pres.motivoSin) sin(pres.motivoSin, `${nombre}: declarado ${pesos(vx)}, importado ${pesos(vm)}.`, datos);
        else if (!row) sin(T_SIR.noAplica, `${nombre}: declarado ${pesos(vx)} y Meta4 no tiene fila de deducciones importada.`, { ...datos, meta4: null });
        else if (faltaCol) sin(T_SIR.noAplica, `${nombre}: declarado ${pesos(vx)} y la tabla de deducciones del paquete no trae la columna ${faltaCol}.`, { ...datos, meta4: null });
        else {
          const d = round2(vx - vm);
          if (estadoPlata(d) === 'dif') {
            dif(pres.igual ? T_SIR.mismoDia : T_SIR.importe,
              `${nombre}: declarado en ARCA ${pesos(vx)}, importado en Meta4 ${pesos(vm)} (${rub.cols.map(c => row.NOMBRES?.[c] ?? c).join(' + ')}).`
              + (pres.igual ? ' La fecha de presentación es la misma: puede ser una rectificación del mismo día.' : ''), { ...datos, dif: d, importe: d });
          }
        }
        const esNoDed = noDed && noCero(vx) && (noDed.tipos.includes(tipo)
          || (tipo === '99' && x.deductions.some(dd => dd.type === '99' && noDed.motivos99.includes(String(dd.reason)) && dd.total > 0)));
        if (esNoDed) noDedAviso.add(nombre);
      }
      for (const [tipo, v] of Object.entries(tot)) {
        if (RUBROS_SIRADIG[tipo] || !noCero(v)) continue;
        suyo.push([`Tipo ${tipo}`, v, null]);
        sin(T_SIR.sinCorrespondencia, `Declaró ${pesos(v)} en el tipo de deducción ${tipo}, que no tiene columna medida en Meta4.`, { rubro: `Tipo ${tipo}`, arca: v });
      }
      if (row) {
        for (const col of COLS_SIN_RUBRO) {
          const v = numSir(row[col]);
          if (noCero(v)) sin(T_SIR.columnaSinRubro, `Meta4 tiene ${pesos(v)} en la columna ${col}, que no tiene un rubro del F.572 medido.`, { rubro: `Columna ${col}`, meta4: v });
        }
      }
      const aparte = Object.entries(row?.SIN_RUBRO || {});
      if (aparte.length) sin(T_SIR.columnaSinRubro, `Meta4 tiene importes que este control no compara: ${aparte.map(([c, v]) => `${c} ${pesos(v)}`).join(', ')}.`, { rubro: `Renglones ${aparte.map(([c]) => c).join(', ')}` });
      if (noDedAviso.size) aviso(T_SIR.noDeducible, `Declaró ${[...noDedAviso].join(', ')}, que en ${anio} no se deduce. El control igual compara lo importado.`);
      const mesesMal = [...new Set(x.deductions.filter(d => d.notices.includes(AVISOS_XML.mesesNoSuman)).map(d => d.type))];
      if (mesesMal.length) aviso(AVISOS_XML.mesesNoSuman, `En el XML, el detalle por mes no suma el total del año en el tipo ${mesesMal.join(', ')}.`);
      // Otros empleos
      if (!cruce.hayOtros) {
        // Sin la tabla de otros empleos no hay contra qué comparar lo declarado: sale sin comparar, nunca como coincidencia.
        const tx = totalOtherJobs(x);
        for (const o of OTROS_EMPLEOS) {
          const vx = tx[o.xml] || 0;
          if (!noCero(vx)) continue;
          suyo.push([`Otros empleos, ${o.nombre}`, vx, null]);
          sin(pres.motivoSin || T_SIR.noAplica, `Otros empleos, ${o.nombre}: declarado ${pesos(vx)} y el paquete no trae la tabla de otros empleos del SIRADIG (siradig_retenciones).`,
            { rubro: `Otros empleos, ${o.nombre}`, arca: vx });
        }
      } else {
        const tx = totalOtherJobs(x);
        for (const o of OTROS_EMPLEOS) {
          const vx = tx[o.xml] || 0;
          const faltaCol = m.oe.length && !(o.col in m.oe[0]);
          const vm = m.oe.length && !faltaCol ? round2(m.oe.reduce((a, r) => a + (numSir(r[o.col]) || 0), 0)) : 0;
          if (!noCero(vx) && !noCero(vm)) continue;
          const nombre = `Otros empleos, ${o.nombre}`;
          const datos = { rubro: nombre, arca: vx, meta4: vm };
          suyo.push([nombre, vx, faltaCol ? null : vm]);
          if (pres.motivoSin) sin(pres.motivoSin, `${nombre}: declarado ${pesos(vx)}, importado ${pesos(vm)}.`, datos);
          else if (faltaCol) sin(T_SIR.noAplica, `${nombre}: declarado ${pesos(vx)} y la tabla de otros empleos del paquete no trae la columna ${o.col}.`, { ...datos, meta4: null });
          else {
            const d = round2(vx - vm);
            if (estadoPlata(d) === 'dif') dif(T_SIR.importe, `${nombre}: declarado en ARCA ${pesos(vx)}, importado en Meta4 ${pesos(vm)}.`, { ...datos, dif: d, importe: d });
          }
        }
      }
      if (propias.some(f => f.sinComparar)) cuenta.sinComparar++;
      else if (propias.some(f => f.alerta)) cuenta.conDiferencia++;
      else cuenta.coinciden++;
    }
    if (!propias.some(f => f.alerta) && P.tipo === 'A') {
      fila(T_SIR.coincide, { obs: 'La presentación del ZIP es la importada y cada rubro declarado quedó con su importe.', arca: textoPres(x), meta4: P.pres.importada, rubro: 'Presentación', cuenta: suyo });
    }
    if (suyo.length && P.legajo) declarado[P.legajo] = suyo;
    filas.push(...propias);
  }

  const desconocidos = personas.filter(P => P.tipo === 'cuil_desconocido').length;
  if (desconocidos) fueraDeLegajo.push(`${plural(desconocidos, 'presentación del ZIP es', 'presentaciones del ZIP son')} de un CUIL que Meta4 no conoce`);
  notas.push('Compara lo que cada empleado declaró en el F.572 (ZIP de ARCA) con lo que quedó importado en Meta4: mide la importación, no lo que Ganancias tomó ni los topes. '
    + 'Cada rubro va total del año contra total del año, con un peso de tolerancia.');
  notas.push('La presentación: si el empleado presentó después de la importación, falta reimportar; si la importación es posterior y quedó una presentación más vieja, importó una vieja; '
    + 'si Meta4 tiene una presentación más nueva que la del ZIP, no se compara (hay que conseguir la bajada que se usó).');
  notas.push(`${cuenta.coinciden} coinciden, ${cuenta.conDiferencia} con diferencia, ${cuenta.sinComparar} sin comparar, ${cuenta.unSoloLado} de un solo lado (ZIP o Meta4), ${cuenta.otroAgente} con otro agente de retención.`);
  if (cuenta.variasImportaciones) {
    notas.push(`${plural(cuenta.variasImportaciones, 'legajo tiene', 'legajos tienen')} más de una importación de deducciones de ${anio} en Meta4: se comparó la de fecha más nueva.`);
  }
  if (!noDed) notas.push(`[FALTA: lista de lo que no se deduce en ${anio}] No se avisa qué rubros declarados no se deducen ese año.`);
  const cambiaron = filas.filter(f => f.caso === T_SIR.cambio).length;
  notas.push(zip.anterior
    ? `Comparado con el F.572 bajado el ${zip.anterior.fecha} (el último es del ${zip.anterior.hasta}): ${cambiaron ? `${plural(cambiaron, 'empleado cambió', 'empleados cambiaron')} su declaración` : 'nadie cambió su declaración'}. Sale como aviso y no cuenta como diferencia.`
      + (sinAnterior ? ` De ${plural(sinAnterior, 'empleado', 'empleados')} no está la presentación anterior en los ZIP cargados: no se sabe qué cambió.` : '')
    : 'No dice qué cambió cada empleado de un mes a otro: para verlo, sumá también el ZIP del F.572 del mes anterior.');
  const conLegajo = personas.filter(P => P.legajo !== null);
  // "Sin comparar" se muestra como hallazgo pero no cuenta como legajo para revisar: deja el control en amarillo (Guille, 06/12/2026).
  const conAlerta = new Set(filas.filter(f => f.alerta && !f.sinComparar && f.legajo !== '').map(f => f.legajo));
  const sinComp = new Set(filas.filter(f => f.sinComparar && f.legajo !== '' && !conAlerta.has(f.legajo)).map(f => f.legajo));
  const conAviso = new Set(filas.filter(f => f.aviso && f.legajo !== '' && !conAlerta.has(f.legajo) && !sinComp.has(f.legajo)).map(f => f.legajo));
  return { ...base, filas, declarado, columnasMiradas: ['Rubro', 'Declarado en ARCA', 'Importado'], notas, cuenta, presentaciones: zip.porCuil.size, legajosAlerta: [...conAlerta],
    ...(fueraDeLegajo.length ? { fueraDeLegajo } : {}),
    ...(sinComp.size ? { sinControlar: true } : {}),
    // Un CUIL que Meta4 no conoce es grave (D-036 del Control IG): no tiene legajo que contar, pero pinta rojo.
    ...(desconocidos ? { pisoRojo: true } : {}),
    conteos: { evaluados: new Set(conLegajo.map(P => P.legajo)).size, alertas: conAlerta.size, avisos: conAviso.size, sinComparar: sinComp.size } };
}

// ── 14 Cargas de familia ─────────────────────────────────────────────────────

const textoCarga = (par, d, h, pct) => `${par === null || par === undefined || par === '' ? '[FALTA]' : par} · meses ${d ?? '?'} a ${h ?? '?'} · ${pct ?? '?'} %`;
const categoriaArca = (cod) => PARENTESCOS_ARCA[String(cod ?? '').trim()]?.categoria ?? null;

/**
 * 14 (a): familiar por familiar, lo declarado en el XML contra lo importado en
 * `siradig_familiares`. Se busca al familiar por su documento (columna CUIL_F,
 * si el paquete la trae) o por su fecha de nacimiento; si no hay ninguna de las
 * dos, por lo declarado (categoría, meses y porcentaje). Devuelve los hallazgos
 * en castellano: { graves: string[], sinComparar: string[], avisos: string[] }.
 */
function compararCargas(x, filasFam, motivoSin) {
  const filasM = filasFam.filter(r => txt(r.PARENTESCO) !== '');
  const graves = [], sinComparar = [], avisos = [];
  if (motivoSin) {
    if (x.dependents.length || filasM.length) sinComparar.push(`${motivoSin} (cargas de familia: ${x.dependents.length} en el XML, ${filasM.length} en Meta4)`);
    return { graves, sinComparar, avisos };
  }
  const catM = (r) => { const pm = txt(r.PARENTESCO).toUpperCase(); return /^\d+$/.test(pm) ? categoriaArca(pm) : LETRAS_META4[pm] || null; };
  const mismosMeses = (cx, r) => numSir(r.MES_DESDE) === cx.monthFrom && numSir(r.MES_HASTA) === cx.monthTo
    && (cx.percentage === null || numSir(r.PORCENTAJE) === cx.percentage);
  // El 103 (hijo de 18 a 24) se declara pero no es carga: no tiene letra en Meta4, así que se reconoce por el mismo número.
  const mismoSinCategoria = (cx, r) => {
    const cod = String(cx.relationship ?? '').trim();
    return !!PARENTESCOS_ARCA[cod] && !categoriaArca(cod) && txt(r.PARENTESCO) === cod;
  };
  const iguales = (cx, r) => {
    const cat = categoriaArca(cx.relationship);
    return ((!!cat && catM(r) === cat) || mismoSinCategoria(cx, r)) && mismosMeses(cx, r);
  };
  const usadas = new Set(), pares = new Map();
  const emparejar = (criterio) => {
    x.dependents.forEach((cx, i) => {
      if (pares.has(i)) return;
      const k = filasM.findIndex((r, j) => !usadas.has(j) && criterio(cx, r));
      if (k >= 0) { usadas.add(k); pares.set(i, k); }
    });
  };
  emparejar((cx, r) => !!cx.document && onlyDigits(r.CUIL_F) === cx.document);
  emparejar((cx, r) => !!cx.birthDate && fechaPaquete(r.FEC_NAC) === cx.birthDate && iguales(cx, r));
  emparejar((cx, r) => !!cx.birthDate && fechaPaquete(r.FEC_NAC) === cx.birthDate);
  // Sin documento ni fecha de nacimiento de los dos lados: por lo declarado, y después por la categoría.
  const sinClave = (cx, r) => !(cx.birthDate && fechaPaquete(r.FEC_NAC)) && !(cx.document && onlyDigits(r.CUIL_F));
  emparejar((cx, r) => sinClave(cx, r) && iguales(cx, r));
  emparejar((cx, r) => sinClave(cx, r) && !!categoriaArca(cx.relationship) && catM(r) === categoriaArca(cx.relationship));
  emparejar((cx, r) => sinClave(cx, r) && mismoSinCategoria(cx, r));
  x.dependents.forEach((cx, i) => {
    const cat = categoriaArca(cx.relationship);
    const rotulo = `${NOMBRE_CATEGORIA[cat] || `parentesco ${cx.relationship}`} (${textoCarga(cx.relationship, cx.monthFrom, cx.monthTo, cx.percentage)})`;
    if (!pares.has(i)) { graves.push(`${T_SIR.cargaNoImportada}: ${rotulo}`); return; }
    const r = filasM[pares.get(i)];
    const pm = txt(r.PARENTESCO);
    if (!iguales(cx, r)) graves.push(`${T_SIR.cargaDistinta}: en ARCA ${rotulo}; en Meta4 ${textoCarga(pm, numSir(r.MES_DESDE), numSir(r.MES_HASTA), numSir(r.PORCENTAJE))}`);
    else if (mismoSinCategoria(cx, r)) avisos.push(`${rotulo}: es un hijo de 18 a 24 años, que no suma importe, y quedó importado con el número de ARCA. No se pudo confirmar cómo lo guarda Meta4`);
    else if (/^\d+$/.test(pm)) graves.push(`${T_SIR.numero}: ${rotulo}. Meta4 no la va a computar: hay que reimportar`);
  });
  filasM.forEach((r, k) => {
    if (!usadas.has(k)) graves.push(`${T_SIR.cargaDeMas}: ${textoCarga(txt(r.PARENTESCO), numSir(r.MES_DESDE), numSir(r.MES_HASTA), numSir(r.PORCENTAJE))}`);
  });
  return { graves, sinComparar, avisos };
}

/**
 * 14 = cargas de familia del Control IG (decisión de Guille, 05/12/2026).
 *   (a) Familiar por familiar: lo declarado en el F.572 contra lo importado.
 *   (b) El importe: lo que corresponde por lo declarado, con la tabla acumulada
 *       de ARCA del año (parentesco por código de ARCA; meses hasta el mes
 *       fiscal de la fecha de pago de Ganancias; liquidación final con la tabla
 *       anual), contra la deducción por cónyuge y por hijos computada en el
 *       último pago del mes (acumulada del año: no se suman los pagos). A un peso.
 */
function runM4pCargasFamiliaCalculo(_primaryRows, _tabRows, mapping) {
  const e = sinPaquete(mapping); if (e) return e;
  const { paquete: p, period } = mapping;
  const motivos = motivosDe('m4p_cargas_familia', mapping);
  if (motivos.length) return noCorrio(period, motivos);

  const cc = colsAncla(p, 'ded_cony'), ch = colsAncla(p, 'ded_hijos'), co = colsAncla(p, 'ded_otras');
  if (!cc.length || !ch.length) {
    return noCorrio(period, [['ded_cony', cc], ['ded_hijos', ch]].filter(([, v]) => !v.length).map(([k]) => faltaAncla(p, k)));
  }
  const cruce = cruceSiradig(mapping);
  const { anio, zip, personas } = cruce;
  if (!zip.leidos) return noCorrio(period, [`no se pudo abrir ningún ZIP del F.572 (${zip.errores.join('; ')})`]);
  const m = Number(period.slice(5));
  const hayTabla = !!CARGAS_POR_ANIO[anio];
  const hayFechas = usable(mapping, 'rl_fechas');
  const fechasIg = fechasPorPago(mapping, 'FECHA_PAGO_IG_ST');
  const fechasBaja = fechasPorPago(mapping, 'FECHA_BAJA');
  const base = { controlId: 'm4p_cargas_familia', period, parametrosCliente: [] };
  const notas = contexto(p);
  const fueraDeLegajo = [];
  notasDelZip(cruce, notas, fueraDeLegajo);

  const porLegajo = new Map(personas.filter(P => P.legajo !== null).map(P => [P.legajo, P]));
  const legs = new Set([...porLegajo.keys(), ...p.liquidados(period)]);
  const filas = [];
  let declarados = 0, sinFechaIg = 0, finales = 0, sinImporte = 0;
  for (const l of [...legs].sort()) {
    const P = porLegajo.get(l) || null;
    // La presentación del legajo: la de su persona o, si su CUIL quedó asignado a otro legajo, la del CUIL.
    const x = P?.x || zip.porCuil.get(cruce.cuilDe.get(l)) || null;
    const esA = !!x && x.section === 'A';
    const cargasXml = esA ? x.dependents : [];
    const famM4 = (P?.m?.fam || []).filter(r => txt(r.PARENTESCO) !== '');
    const k = pagoReferencia(p, period, l, [...cc, ...ch, ...co]);
    const comp = k ? {
      C: centavos(cc.reduce((s, c) => s + (k.cols.get(c) || 0), 0)),
      H: centavos([...ch, ...co].reduce((s, c) => s + (k.cols.get(c) || 0), 0)),
    } : null;
    if (!cargasXml.length && !famM4.length && !(comp && (noCero(comp.C) || noCero(comp.H)))) continue;

    const fila = { legajo: l, familiares: esA ? cargasXml.length : null, enMeta4: famM4.length, mesTope: null, final: false,
      espC: null, compC: comp?.C ?? null, difC: null, espH: null, compH: comp?.H ?? null, difH: null,
      pago: k?.pago ?? null, presentacion: x ? textoPres(x) : null, alerta: false, sugerencia: null, obs: '' };
    const hallazgos = [], sinComp = [], avisosFila = [];
    let otrasCargas = false;             // el sistema tiene importada otra presentación, con otras cargas
    declarados += cargasXml.length;

    // (a) familiar por familiar
    if (P?.tipo === 'A') {
      // Con otra presentación importada, si las cargas son las mismas la comparación vale igual. Importada con el número de ARCA es la misma.
      const conEsas = P.pres.motivoSin ? compararCargas(x, P.m.fam, null).graves : [];
      otrasCargas = conEsas.some(g => !g.startsWith(T_SIR.numero));
      if (otrasCargas) hallazgos.push(...conEsas.filter(g => g.startsWith(T_SIR.numero)));   // está mal con cualquier presentación
      const r = compararCargas(x, P.m.fam, otrasCargas ? P.pres.motivoSin : null);
      hallazgos.push(...r.graves);
      sinComp.push(...r.sinComparar.map(s => `Sin comparar. ${s}`));
      avisosFila.push(...r.avisos);
    } else if (P?.tipo === 'A_sin_importar' && cargasXml.length) {
      hallazgos.push(`${T_SIR.noImportado}: declaró ${plural(cargasXml.length, 'carga de familia', 'cargas de familia')} en el F.572 (${textoPres(x)}) y Meta4 no tiene nada importado`);
    } else if (P?.tipo === 'solo_meta4' && famM4.length) {
      hallazgos.push(`${T_SIR.sinPresentacion}: Meta4 tiene ${plural(famM4.length, 'carga importada', 'cargas importadas')} y el empleado no está en ningún ZIP cargado`);
    } else if (P?.tipo === 'B' && famM4.length) {
      hallazgos.push(`${T_SIR.otroAgente} y Meta4 le tiene ${plural(famM4.length, 'carga importada', 'cargas importadas')}`);
    }

    // (b) el importe, sólo si el legajo cobró en el mes
    if (k) {
      const claveF = `${k.leg}|${k.pago}|${k.imput}`;
      const fIg = fechasIg.get(claveF) || null;
      let mesTope = m;                 // sin la fecha de Ganancias: el mes del pago, y se avisa
      if (!fIg) sinFechaIg++;
      else if (Number(fIg.slice(0, 4)) > anio) mesTope = 12;
      else if (Number(fIg.slice(0, 4)) === anio) mesTope = Number(fIg.slice(5, 7));
      // Liquidación final (D-050 del Control IG): la baja cae en el mes fiscal o en el mes del pago, y no es anterior al alta.
      const fases = p.fases.get(l) || [];
      const bajaPago = fechasBaja.get(claveF) || null;
      const candidatas = bajaPago ? [{ baja: bajaPago, alta: fases.filter(f => f.alta && f.alta <= bajaPago).map(f => f.alta).sort().pop() || null }]
        : fases.filter(f => f.baja);
      const final = candidatas.some(f => (!f.alta || f.baja >= f.alta)
        && ((Number(f.baja.slice(0, 4)) === anio && Number(f.baja.slice(5, 7)) === mesTope) || f.baja.slice(0, 7) === k.pago.slice(0, 7)));
      Object.assign(fila, { mesTope, final });
      if (final) finales++;
      if (!x) {
        if (noCero(comp.C) || noCero(comp.H)) hallazgos.push(`Deducción por cargas de familia computada en el pago del ${k.pago} (cónyuge ${pesos(comp.C)}, hijos ${pesos(comp.H)}) y el empleado no está en ningún ZIP cargado: no se puede verificar`);
      } else if (!esA) {
        if (noCero(comp.C) || noCero(comp.H)) hallazgos.push(`Deducción por cargas de familia computada en el pago del ${k.pago} (cónyuge ${pesos(comp.C)}, hijos ${pesos(comp.H)}) y el empleado eligió otro agente de retención`);
      } else {
        const esp = expectedDependents(cargasXml, { year: anio, month: mesTope, final });
        if (!esp.amounts) {
          sinImporte++;
          hallazgos.push(`No se calcula el importe: ${esp.missing.join('; ')}`);
        } else {
          const espC = esp.amounts.conyuge, espH = round2(esp.amounts.hijo + esp.amounts.hijo_incapacitado);
          Object.assign(fila, { espC, espH, difC: centavos(comp.C - espC), difH: centavos(comp.H - espH) });
          // Si la otra presentación ya estaba para ese pago, el importe sale de ella y no de la del ZIP.
          const conLaOtra = otrasCargas && P.pres.importada <= k.pago;
          const difs = conLaOtra ? [] : [['cónyuge', espC, comp.C], ['hijos', espH, comp.H]].filter(([, a, b]) => Math.abs(a - b) > TOL_PESO + EPS);
          if (difs.length) {
            const cuando = final
              ? `liquidación final: tabla anual de ARCA por los meses declarados (fecha de pago de Ganancias ${fIg || '[FALTA]'})`
              : `meses hasta ${String(mesTope).padStart(2, '0')}/${anio} por la fecha de pago de Ganancias ${fIg || '[FALTA: sin FECHA_PAGO_IG_ST, se usó el mes del pago]'}`;
            hallazgos.push(difs.map(([nom, a, b]) => `Deducción por ${nom}: corresponde ${pesos(a)} por lo declarado en ARCA y Meta4 computó ${pesos(b)}${!noCero(b) ? ' (en cero)' : ''}`).join('; ')
              + ` (pago del ${k.pago}; ${cuando})`
              + (x.date && x.date > k.pago ? `. La presentación (${x.date}) es posterior al pago` : ''));
          }
        }
      }
    }
    if (hallazgos.length || sinComp.length) Object.assign(fila, { alerta: true, obs: `${[...hallazgos, ...sinComp, ...avisosFila].join('. ')}.` });
    else if (avisosFila.length) Object.assign(fila, { aviso: true, obs: `${avisosFila.join('. ')}.` });
    // Sólo "sin comparar": se muestra, pero no cuenta como legajo para revisar y deja el control en amarillo (Guille, 06/12/2026).
    if (!hallazgos.length && sinComp.length) fila.sinComparar = true;
    filas.push(fila);
  }

  const alertas = filas.filter(f => f.alerta && !f.sinComparar).length;
  const sinCompN = filas.filter(f => f.sinComparar).length;
  if (!filas.length) {
    return { ...base, filas: [], notas, conteos: { evaluados: 0, alertas: 0 }, ...(fueraDeLegajo.length ? { fueraDeLegajo } : {}),
      sinMovimientos: true,
      sinDato: `nadie declaró cargas de familia en el F.572 de ${anio}, ni las tiene importadas ni computadas en el mes.` };
  }
  notas.push('Familiar por familiar: lo declarado en el F.572 (parentesco, meses y porcentaje) contra lo importado en Meta4. '
    + 'El familiar se busca por su documento si el paquete lo trae (CUIL_F); si no, por la fecha de nacimiento.');
  notas.push(hayTabla
    ? `El importe: lo que corresponde por lo declarado con la tabla acumulada de ARCA ${anio} (${CARGAS_POR_ANIO[anio].fuente}), contra la deducción por cónyuge (${cc.join('+')}) `
      + `y por hijos (${[...ch, ...co].join('+')}) del último pago del mes (acumulada del año: no se suman los pagos). Un peso de tolerancia. `
      + `Los meses se cuentan hasta el mes de la fecha de pago de Ganancias; en las liquidaciones finales (${finales}), la tabla anual por los meses declarados. `
      + 'Parentescos de ARCA: 1 y 51 cónyuge; 3 y 30 hijo; 31 y 32 hijo incapacitado; el 103 (hijo de 18 a 24) no es carga.'
    : `[FALTA: tabla ARCA del año ${anio}] El importe de las cargas no se calcula: sólo se compara familiar por familiar.`);
  if (hayTabla && (!hayFechas || sinFechaIg)) {
    notas.push(`${plural(sinFechaIg, 'legajo', 'legajos')} sin fecha de pago de Ganancias (${hayFechas ? 'rl_fechas no trae la fila' : 'el paquete no trae rl_fechas'}): para ellos se contaron los meses hasta el mes del pago.`);
  }
  notas.push(`${plural(declarados, 'carga declarada', 'cargas declaradas')} en el F.572 de los legajos evaluados.`);
  return { ...base, filas, notas, familiares: declarados, finales,
    // Al total de lo que corresponde le falta lo declarado en lo que no se pudo leer (D-226).
    totalSin: zip.errores.length ? `sin ${plural(zip.errores.length, 'archivo', 'archivos')} del F.572` : '',
    legajosAlerta: legajosDeFilas(filas, f => f.alerta && !f.sinComparar),
    ...(fueraDeLegajo.length ? { fueraDeLegajo } : {}),
    // Sin tabla del año, o sin poder calcular a nadie, el importe no se controló: no sale verde.
    ...(sinImporte || !hayTabla || sinCompN ? { sinControlar: true } : {}),
    conteos: { evaluados: filas.length, alertas, sinComparar: sinCompN } };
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
  const cobraron = new Map();       // fecha de pago, o de pago para Ganancias → legajos
  // Cada paga con su propia sociedad y las fechas en que puede leer un parámetro, para saber a quién le toca. Por tipo de pago:
  // un importe y su reverso en otro tipo se compensan, y los dos lo usaron.
  const todas = [...p.todasLasEntradas()].map(t => ({ leg: t.leg, cols: t.cols, sociedad: t.sociedad || p.sociedad.get(t.leg),
    fechas: [t.pago, t.imput, fechasIg.get(`${t.leg}|${t.pago}|${t.imput ?? ''}`)].filter(Boolean) }));
  let ventanaIni = null;
  for (const k of pagosDe(p).porClave.values()) {
    if (ventanaIni === null || k.pago < ventanaIni) ventanaIni = k.pago;
    const s = p.sociedad.get(k.leg), fi = fechasIg.get(`${k.leg}|${k.pago}|${k.imput}`);
    for (const f of [k.pago, fi]) if (f) add(cobraron, f, k.leg);
    for (const [col, v] of k.cols) if (noCero(v)) add(pagasCol, col, `${s}|${k.pago}`);
    if (colJub && !noCero(k.cols.get(colJub))) continue;     // paga que no calcula aportes (anticipo, adelanto)
    add(pagos, s, k.pago);
    add(lecturas, s, k.pago);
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
  const porEmpresa = [];            // lo cargado por empresa cuando el paquete no dice de qué sociedad es
  const sociedadesDe = new Map();   // empresa → sociedades en que aparece
  for (const r of p.tablas.hist_empresas || []) if (txt(r.ID_SOCIEDAD)) add(sociedadesDe, txt(r.ID_EMPRESA), txt(r.ID_SOCIEDAD));
  /** La empresa del legajo en esa fecha; si ese día no tenía, la última que tuvo, o la primera si se le pagó antes de su alta. */
  const empresaDe = (leg, f) => {
    const hist = [...(p.histEmp.get(leg) || [])].sort((x, y) => String(x.inicio || '').localeCompare(String(y.inicio || '')));
    const antes = hist.filter(x => !x.inicio || x.inicio <= f);
    return (antes.find(x => !x.fin || x.fin >= f) || antes.at(-1) || hist[0])?.empresa || null;
  };
  /** ¿Todos los que cobraron en esas fechas tienen ese parámetro cargado, con un solo valor, para la empresa en que estaban? */
  const cargadoPorEmpresa = (idc, fechas) => {
    const filas = porEmpresa.filter(x => x.concepto === idc);
    return filas.length > 0 && fechas.every(f => cobraron.has(f) && [...new Set([...cobraron.get(f)].map(l => empresaDe(l, f)))].every(e =>
      e && (sociedadesDe.get(e)?.size || 0) <= 1 && new Set(filas.filter(x => x.empresa === e && x.ini && x.ini <= f && f <= x.fin).map(x => x.valor)).size === 1
      && filas.some(x => x.empresa === e && x.valor !== null && x.ini && x.ini <= f && f <= x.fin)));
  };
  if (!usable(mapping, 'val_empresa')) {
    notasSoc.push('El paquete no trae lo cargado por empresa (val_empresa): sólo se miran los parámetros por sociedad.');
  } else if (valEmpresaSinSociedad(p)) {
    const deEllas = p.tablas.val_empresa.filter(r => empresas.has(txt(r.ID_EMPRESA)));
    // Con una sola sociedad con legajos, lo cargado para las empresas de esos legajos es de ella.
    const unica = socs.size === 1;
    if (unica) for (const r of p.tablas.val_empresa) porEmpresa.push({ empresa: txt(r.ID_EMPRESA), concepto: idNum(r.ID_CONCEPTO), ini: fechaPaquete(r.FEC_INICIO), fin: fechaPaquete(r.FEC_FIN) || FIN_ABIERTO, valor: numPaquete(r.VALOR) });
    notasSoc.push(`val_empresa no trae la sociedad de cada fila (columna ID_SOCIEDAD): ${plural(deEllas.length, 'fila', 'filas')} de la empresa ${[...empresas].sort().join(', ') || '—'} ${unica
      ? 'sólo se miraron para saber si un parámetro sin valor en la sociedad está cargado por empresa.' : 'no se miraron.'}`);
  } else {
    for (const r of p.tablas.val_empresa) {
      if (socs.has(txt(r.ID_SOCIEDAD)) && empresas.has(txt(r.ID_EMPRESA))) {
        sumar(txt(r.ID_SOCIEDAD), r, `empresa ${txt(r.ID_EMPRESA)} tipo ${txt(r.ID_TIPO_APLICACION)}`);
      }
    }
  }
  const formulas = formulasVigentes(mapping);
  if (!formulas) notasSoc.push('Sin fórmulas vigentes en el paquete: se controlan todos los parámetros.');

  // Lo que va a un total que no es el del recibo impreso es plata, y no sólo un dato de otra cuenta.
  const enElRecibo = new Set((p.tablas.totales || []).filter(r => /recibo/i.test(txt(r.N_TOTAL))).map(r => parseInt(r.ID_TOTAL, 10)));
  const sumaATotales = (idc) => (!p.tablas.normas ? !!p.colConcepto(idc) : p.tablas.normas.some(r => idNum(r.ID_CONCEPTO) === idc
    && [...String(r.SALIDA_TOTAL ?? '')].some((c, i) => c === '1' && !enElRecibo.has(i + 1))));
  const columnaDe = (id) => { const c = p.colConcepto(id); return c && p.colsRl.has(c) ? c : null; };
  /** Dónde impacta el parámetro y a quién, en las pagas del mes o anteriores que caen en esos tramos. Sin fórmulas no se sabe. */
  const impactoEn = (soc, idc, tramos) => (formulas ? impactoDe({ idc, formulas, lectores: [...lectoresDe(idc, formulas)].filter(k => k !== idc), columnaDe, incompletas: !!p.ilegibles,
    nombreDe: (id) => p.nombreConcepto(id), sumaATotales: sumaATotales(idc),
    pagas: todas.filter(k => (k.sociedad === soc || sociedadFija(idc, formulas)) && k.fechas.some(f => f <= mesFin && tramos.some(([x, y]) => entre(f, x, y)))) }) : null);

  const filas = [], miradas = [];
  const conExtra = [], pasaronAEmpresa = [], sinUso = [], noUsados = [], puntuales = [], soloDic = [], sinEfecto = [], viejos = [], futuros = [];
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
      // Ninguna vigencia toca la ventana del paquete: se dejó de cargar hace tiempo, o lo cargado empieza después del mes.
      const desde = ff.map(x => x.ini).filter(x => x > mesFin).sort()[0];
      const hasta = ff.filter(x => x.ini <= mesFin).map(x => x.fin).sort().pop();
      if (desde) futuros.push(`${idc} (desde el ${desde}${hasta ? `; antes, hasta el ${hasta}` : ''})`);
      else viejos.push(`${idc} (última vigencia hasta el ${hasta})`);
      continue;
    }
    evaluados++;
    const defectos = [], suyas = filas.length;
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
          defectos.push({ obs: `dos filas ${i} a ${f} con valores distintos (${[...per.get(k)].sort((x, y) => x - y).map(pesos).join(', ')})`, tramos: [[i, f]] });
        }
      }
      for (let x = 0; x < fn.length; x++) {
        for (let y = x + 1; y < fn.length; y++) {
          const u = fn[x], v = fn[y];
          if ((u.ini !== v.ini || u.fin !== v.fin) && v.ini <= u.fin && u.ini <= v.fin && !igual(u.valor, v.valor)) {
            defectos.push({ obs: `vigencias superpuestas con valor distinto: ${u.ini}..${u.fin} = ${pesos(u.valor)} y ${v.ini}..${v.fin} = ${pesos(v.valor)}`,
              tramos: [[v.ini, u.fin < v.fin ? u.fin : v.fin]] });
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
        if (sin.length) defectos.push({ obs: `sin valor en las pagas del mes que lo leen (con aportes o con una fórmula que lo usa) ${sin.join(', ')} (el mes anterior sí tenía)`, tramos: sin.map(x => [x, x]), falta: true });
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
          if (afect.length && cargadoPorEmpresa(idc, afect)) {
            pasaronAEmpresa.push(idc);
            filas.push({ ...fila, caso: 'Cargado por empresa', aviso: true, obs: `En la sociedad no tiene valor del ${g0} al ${g1}, pero está cargado por empresa para todos los que cobraron en ese tramo.` });
          } else if (afect.length) {
            defectos.push({ obs: `sin valor del ${g0} al ${g1}, y hay pagas que lo leen en ese tramo (${afect.slice(0, 6).join(', ')}${afect.length > 6 ? ` y ${afect.length - 6} más` : ''})`, tramos: [[g0, g1]], falta: true });
          } else {
            sinEfecto.push(`${soc} ${idc} del ${g0} al ${g1}`);
            filas.push({ ...fila, caso: 'Hueco sin efecto', aviso: true, obs: `Sin valor del ${g0} al ${g1}; ninguna paga que lo lee cayó en ese tramo.` });
          }
        }
      }
    }
    const conEmpresa = ff.some(x => x.nivel !== 'sociedad');
    for (const { obs, tramos, falta } of defectos) {
      const impacto = impactoEn(soc, idc, tramos), nadie = falta && nadieLoUso(impacto);
      if (nadie) sinUso.push(`${idc} ${tramos.map(([x, y]) => (x === y ? `el ${x}` : `del ${x} al ${y}`)).join(', ')}`);
      filas.push({ ...fila, caso: nadie ? 'Nadie lo usó' : falta ? 'Sin valor' : 'Valores distintos', tramos, ...(impacto ? { impacto } : {}),
        ...(nadie ? { aviso: true } : { alerta: true, sugerencia: null }),
        obs: `${obs[0].toUpperCase()}${obs.slice(1)}${conEmpresa ? ' (con lo cargado por empresa)' : ''}.${nadie ? ' A nadie le cambió la cuenta.' : ''}` });
    }
    if (filas.length === suyas) {
      const hoy = ff.filter(x => x.ini <= mesFin && x.valor !== null).sort((x, y) => x.ini.localeCompare(y.ini)).at(-1);
      miradas.push({ ...fila, dice: `${puntuales.includes(idc) ? 'Es de un pago puntual, que este mes no está' : soloDic.includes(idc) ? 'Se carga sólo en diciembre' : 'Tiene valor en todas las pagas que lo leen'}${hoy ? `. Vale ${pesos(hoy.valor)} desde el ${hoy.ini}` : ''}` });
    }
  }

  const corta = (xs) => xs.slice(0, 15).join('; ') + (xs.length > 15 ? ` y ${xs.length - 15} más` : '');
  notas.push(`Se agrupa por sociedad y concepto (parámetros por sociedad${usable(mapping, 'val_empresa') && !valEmpresaSinSociedad(p) ? ` más lo cargado para la empresa ${[...empresas].sort().join(', ') || '[FALTA: sin empresa en la historia de empresas]'}` : ''}). `
    + (formulas ? 'Sólo parámetros que usa alguna fórmula vigente; s' : 'S') + 'e pide valor en las pagas que calculan aportes (y en su fecha de pago de Ganancias) y en las pagas donde se calculó una fórmula que lee el parámetro; '
    + 'un parámetro cargado por fecha de pago se pide sólo si el mes anterior lo tenía; uno que se carga sólo en diciembre no se pide el resto del año; un hueco en el que no cayó ninguna paga se avisa y no cuenta.');
  if (noUsados.length) notas.push(`No usados por ninguna fórmula (${noUsados.length}): ${corta(noUsados)}.`);
  if (viejos.length) notas.push(`Sin ninguna vigencia desde el ${ventanaIni} (se dejaron de cargar, no se piden): ${viejos.join(', ')}.`);
  if (futuros.length) notas.push(`Lo cargado empieza después del mes (no se piden todavía): ${futuros.join(', ')}.`);
  if (puntuales.length) notas.push(`De pago puntual (sin valor el mes anterior, no se piden): ${puntuales.join(', ')}.`);
  if (soloDic.length) notas.push(`Se cargan sólo en diciembre (no se piden en ${String(m).padStart(2, '0')}): ${soloDic.join(', ')}.`);
  if (pasaronAEmpresa.length) notas.push(`Sin valor en la sociedad y cargados por empresa (no son un faltante): ${corta([...new Set(pasaronAEmpresa)])}.`);
  if (sinUso.length) notas.push(`Sin valor en pagas que lo leen, y a nadie le cambió la cuenta (no cuentan): ${sinUso.join('; ')}.`);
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
  return { ...base, filas, miradas,
    conteos: { evaluados, alertas: new Set(filas.filter(f => f.alerta).map(clave)).size,
      avisos: new Set(filas.filter(f => f.aviso).map(clave)).size } };
}

// ── Lo que el control no miró ("listo con menos") ───────────────────────────

function conLoQueNoMiro(controlId, calcular) {
  return (primaryRows, tabRows, mapping) => {
    const res = calcular(primaryRows, tabRows, mapping);
    if (!res || res.error || !mapping?.carga) return res;
    const sinMirar = sinMirarDe(controlId, mapping);
    // El mismo número de legajo en dos sociedades: acá se tomó como una sola persona. El 19 no agrupa por
    // legajo (cuenta parámetros por sociedad), así que no le toca. El 13 no exige pagos: se mira el mes, si vino.
    const variasSociedades = UNIDAD[controlId].unit === 'legajo'
      ? legajosDudosos(mapping.paquete, mapping.period, Math.max(1, NECESIDADES_FISCAL[controlId].meses)) : [];
    return { ...res, ...(sinMirar.length ? { sinMirar } : {}), ...(variasSociedades.length ? { variasSociedades } : {}) };
  };
}

export const runM4pAportesSac = conLoQueNoMiro('m4p_aportes_sac', runM4pAportesSacCalculo);
export const runM4pSiradig = conLoQueNoMiro('m4p_siradig', runM4pSiradigCalculo);
export const runM4pCargasFamilia = conLoQueNoMiro('m4p_cargas_familia', runM4pCargasFamiliaCalculo);
export const runM4pParametrosVigencia = conLoQueNoMiro('m4p_parametros_vigencia', runM4pParametrosVigenciaCalculo);

// ── summarize: uno para los cuatro ───────────────────────────────────────────

const TITULOS = {
  m4p_aportes_sac: 'Aportes sobre SAC',
  m4p_siradig: 'SIRADIG: el F.572 de ARCA contra lo importado',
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
/** ¿Es uno de los controles de este archivo? Sus columnas salen de `columnasFiscal`. */
export const esFiscal = (controlId) => controlId in UNIDAD;

/** El 19 avisa sin frenar (criterio de Guille del 04/12/2026): su semáforo nunca pasa de amarillo. */
const TECHO_AVISO = new Set(['m4p_parametros_vigencia']);

const SIN_RESUMEN = ['signed', 'buckets', 'group', 'cause', 'top', 'keys'];

function textoSinMirar(results) {
  const xs = results.sinMirar || [];
  const porQue = results.sistema === 'axton' ? 'no sale en los reportes de Axton que se subieron' : 'al paquete le faltó una tabla o columna que no es imprescindible';
  return xs.length ? `Corrió con menos: ${xs.join('; ')} (${porQue}).` : null;
}

/** Lo que el control encontró y no es de un legajo (un CUIL sin legajo, un archivo ilegible): va aparte de la cuenta. */
function textoFuera(results) {
  const xs = results.fueraDeLegajo || [];
  return xs.length ? `Además, fuera de la cuenta de legajos: ${xs.join('; ')}.` : null;
}

function summarizeM4pFiscal(results) {
  if (results.error) {
    return {
      status: 'error', sinControlar: true, headline: results.error, insights: [],
      unit: null, unitsTotal: null, unitsWithDiff: null,
      diffTotalAmount: null, worstCase: null, contextNote: null,
      resumen: resumenStats({ unit: null, rows: [], notApplicable: SIN_RESUMEN }),
    };
  }
  const u = UNIDAD[results.controlId];
  const titulo = TITULOS[results.controlId];
  const sinMirar = textoSinMirar(results);
  const insightsSinMirar = sinMirar ? [{ type: 'warning', label: sinMirar }] : [];
  // Un archivo que no se pudo leer no es una nota más: queda a la vista, con los avisos.
  const notas = (results.notas || []).map(n => ({ type: n.startsWith(NO_SE_PUDO_LEER) ? 'warning' : 'info', label: n }));
  if (results.sinDato) {
    const fuera = textoFuera(results);
    return {
      status: 'info', headline: `${titulo}: ${results.sinDato}${fuera ? ` ${fuera}` : ''}`, insights: [...insightsSinMirar, ...notas],
      unit: u.unit, unitsTotal: 0, unitsWithDiff: 0, ...sinMovimientosDe(results),
      diffTotalAmount: null, worstCase: null, contextNote: null,
      resumen: resumenStats({ unit: null, rows: [], notApplicable: SIN_RESUMEN }),
    };
  }
  const { evaluados, alertas, avisos } = results.conteos;
  const fuera = textoFuera(results);
  const sociedades = textoVariasSociedades(results);
  const headline = evaluados === 0
    ? `${titulo}: nada para evaluar en el período.`
    : `${titulo}: ${alertas} de ${plural(evaluados, u.uno, u.muchos)} para revisar`
      + (results.conteos.sinComparar ? ` y ${results.conteos.sinComparar} sin poder comparar.` : '.');
  return {
    status: alertas || fuera || sociedades || results.conteos.sinComparar ? 'warning' : 'success',
    headline: fuera ? `${headline} ${fuera}` : headline,
    insights: [
      ...(fuera ? [{ type: 'warning', label: fuera, general: true }] : []),
      ...(sociedades ? [{ type: 'warning', label: sociedades }] : []),
      ...insightsSinMirar,
      ...(results.conteos.sinComparar ? [{ type: 'warning', label: `${plural(results.conteos.sinComparar, u.uno, u.muchos)} sin poder comparar: se muestran, no cuentan como para revisar y dejan el control en amarillo.` }] : []),
      ...(avisos ? [{ type: 'info', label: `${plural(avisos, u.uno, u.muchos)} con aviso, que no cuenta para el semáforo.` }] : []),
      ...notas,
    ],
    ...(TECHO_AVISO.has(results.controlId) ? { semaforoCeiling: 'warn' } : {}),
    unit: u.unit,
    unitsTotal: evaluados,
    unitsWithDiff: alertas,
    // Un control que no evaluó nada, que dejó algo sin controlar o con hallazgos que no son de un legajo no sale verde (D-107).
    // El CUIL del ZIP que Meta4 no conoce pinta rojo por sí solo (13, criterio del Control IG).
    ...(results.pisoRojo ? { semaforoFloor: 'error' }
      : evaluados === 0 || results.sinControlar || fuera || sociedades ? { semaforoFloor: 'warn' } : {}),
    diffTotalAmount: null,
    worstCase: null,
    contextNote: '',   // sin nota repetida en cada tarjeta
    resumen: resumenStats({
      unit: null,
      // El 19 cuenta parámetros con vigencia (sociedad + concepto), no legajos: no publica quiénes son.
      ...(u.unit === 'legajo' ? resumenPorLegajo(results.legajosAlerta, alertas) : { rows: [], notApplicable: SIN_RESUMEN }),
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

/** Encabezados del CSV y del copiado: el que se repite lleva adelante su banda («Jubilación: Retenido»). */
export const encabezadosCsv = (columns) => columns.map(c => (c.band && columns.some(o => o !== c && o.label === c.label) ? `${c.band}: ${c.label}` : c.label));

/** Columnas de la planilla y del CSV por control. También las usa el Excel de la corrida automática (D-152). */
export function columnasFiscal(results) {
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
      num('tope', 'Tope de aportes', 'SAC', { close: true, total: false }),
      num('baseEsp', 'Base esperada', 'Base del SAC', { sub: 'menor entre SAC y tope × días / 360' }),
      num('baseM4', 'Base de Meta4', 'Base del SAC', { sub: 'SAC imponible' }),
      num('dif', 'Diferencia', 'Base del SAC', { close: true, sub: results.conBaseMeta4 ? 'Meta4 − esperada' : 'aportes liquidados − esperados', ...(results.conBaseMeta4 ? {} : {}) }),
      obs, sug];
  }
  const texto = (key, label, band, extra = {}) => ({ key, label, band, cell: f => esc(f[key] ?? '—'), csv: f => f[key] ?? '', ...extra });
  // Declarado e importado: un importe, o un texto (la presentación, "eligió otro agente").
  const mixto = (key, label, band, extra = {}) => ({ key, label, band,
    cell: f => esc(typeof f[key] === 'number' ? fmtNum(f[key]) : f[key] ?? '—'),
    csv: f => (typeof f[key] === 'number' ? fmtNum(f[key]) : f[key] ?? ''), ...extra });
  if (id === 'm4p_siradig') {
    const SISTEMA = results.sistema === 'axton' ? 'Axton' : 'Meta4';
    return [{ ...legajo, cell: f => esc(f.legajo || f.quien || '—'), csv: f => f.legajo || f.quien || '' },
      texto('caso', 'Caso', 'Comparación'),
      texto('rubro', 'Rubro', 'Comparación'),
      mixto('arca', 'Declarado en ARCA', 'Comparación', { sub: 'F.572, total del año' }),
      mixto('meta4', `Importado en ${SISTEMA}`, 'Comparación'),
      num('dif', 'Diferencia', 'Comparación', { close: true, sub: `ARCA − ${SISTEMA}` }),
      texto('presentacion', 'Presentación del ZIP', 'Presentación', { sub: 'número y fecha' }),
      texto('importada', 'Presentación importada', 'Presentación', { close: true, sub: `fecha en ${SISTEMA}` }),
      obs];
  }
  if (id === 'm4p_cargas_familia') {
    const meses = f => (f.mesTope === null ? '—' : f.final ? 'tabla anual (final)' : String(f.mesTope).padStart(2, '0'));
    return [legajo,
      { key: 'familiares', label: 'Cargas en ARCA', sub: 'declaradas en el F.572', band: 'Declarado', cell: f => esc(cant(f.familiares)), csv: f => cant(f.familiares) },
      { key: 'enMeta4', label: 'Cargas en Meta4', sub: 'importadas', band: 'Declarado', cell: f => esc(cant(f.enMeta4)), csv: f => cant(f.enMeta4) },
      { key: 'mesTope', label: 'Meses hasta', sub: 'mes de la fecha de pago de Ganancias', band: 'Declarado', close: true,
        cell: f => esc(meses(f)), csv: meses },
      num('espC', 'Corresponde', 'Cónyuge', { sub: 'tabla de ARCA' }), num('compC', 'Computada', 'Cónyuge'), num('difC', 'Diferencia', 'Cónyuge', { close: true }),
      num('espH', 'Corresponde', 'Hijos', { sub: 'tabla de ARCA' }), num('compH', 'Computada', 'Hijos'), num('difH', 'Diferencia', 'Hijos', { close: true }),
      obs];
  }
  return [
    { key: 'sociedad', label: 'Sociedad', band: 'Parámetro', cell: f => esc(f.sociedad), csv: f => f.sociedad },
    { key: 'concepto', label: 'Concepto', band: 'Parámetro', cell: f => esc(f.concepto), csv: f => f.concepto },
    { key: 'nombre', label: 'Nombre', band: 'Parámetro', close: true, cell: f => esc(f.nombre || '—'), csv: f => f.nombre || '' },
    { key: 'caso', label: 'Caso', band: 'Revisión', cell: f => esc(f.caso), csv: f => f.caso },
    { key: 'impacto', label: 'Dónde impacta', band: 'Revisión', cell: f => esc(dondeImpacta(f) || '—'), csv: dondeImpacta },
    { key: 'afecta', label: 'A quién afecta', band: 'Revisión', cell: f => esc(aQuien(f.impacto) || '—'), csv: f => aQuien(f.impacto) },
    { key: 'afectados', label: 'Legajos', band: 'Revisión', cell: f => esc((f.impacto?.legajos || []).join(', ') || '—'), csv: f => (f.impacto?.legajos || []).join(', ') },
    obs];
}

/** Un parámetro: en qué conceptos se usa y para qué, en una línea. */
const dondeImpacta = (f) => (f.impacto?.usos || []).map(u => `${u.concepto} ${u.nombre}: ${u.que}`).join('; ');

const esParametros = (results) => results.controlId === 'm4p_parametros_vigencia';

function renderCasosTab(panel, results, contexto) {
  const columns = columnasFiscal(results);
  const headers = encabezadosCsv(columns);
  const rowsCsv = () => results.filas.map(f => columns.map(c => c.csv(f)));
  const u = UNIDAD[results.controlId];
  renderCasosDelPaquete(panel, { results, columns, contexto, unidad: u,
    onExport: (exportEl) => renderExportMenu(exportEl, {
      items: [
        { key: 'csv', label: '📄 Exportar CSV', desc: 'La tabla completa, sin formato.',
          action: () => downloadCsv(headers, rowsCsv(), `${results.controlId}_${results.period}.csv`) },
        { key: 'copy', label: '📋 Copiar la tabla', desc: 'Se pega directo en Excel.',
          action: () => copyRowsToClipboard(headers, rowsCsv()) },
      ],
      note: esParametros(results) ? 'Lleva parámetros de la sociedad: es de uso interno del estudio.' : 'Lleva legajos e importes: es de uso interno del estudio.',
    }),
  });
}

function renderM4pFiscal(results, container, contexto) {
  if (results.error) {
    container.innerHTML = `<p class="text-muted" style="padding:var(--sp-4);">${esc(results.error)}</p>`;
    return;
  }
  container.innerHTML = '';
  // Lo que quedó afuera (un archivo del ZIP que no se pudo leer) se dice también acá adentro, no sólo en la tarjeta.
  const fuera = textoFuera(results);
  const sociedades = textoVariasSociedades(results);
  if (results.sinDato) {
    renderVerdict(container, { tone: sinMovimientosDe(results).sinMovimientos ? 'info' : 'warn', title: `${TITULOS[results.controlId]}: ${fuera ? 'no se pudo medir nada, y quedó algo sin leer' : 'no hay nada que medir'}`,
      body: esc(`${results.sinDato}${fuera ? ` ${fuera}` : ''}`) });
    return;
  }
  if (results.filas.length === 0) {
    renderVerdict(container, { tone: fuera || sociedades ? 'warn' : 'ok', title: `${TITULOS[results.controlId]}: ${fuera || sociedades ? 'nada marcado, pero quedó algo para mirar' : 'nada para revisar'}`,
      body: `Ningún ${UNIDAD[results.controlId].uno} quedó marcado.${fuera ? ` ${esc(fuera)}` : ''}` });
    return;
  }
  // Lo que decía la solapa «Resumen» ya está en la tarjeta y en las filas (D-233).
  renderCasosTab(container, results, contexto);
}

export const renderM4pAportesSacResults = renderM4pFiscal;
export const renderM4pSiradigResults = renderM4pFiscal;
export const renderM4pCargasFamiliaResults = renderM4pFiscal;
export const renderM4pParametrosVigenciaResults = renderM4pFiscal;
