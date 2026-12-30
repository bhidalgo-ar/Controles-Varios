// meta4GananciasFilas.js — Lo que Ganancias guardó y lo liquidado del año, para los controles de Impuesto y de Variaciones
//
// Esos dos controles comparten la cuenta entre Meta4 y Axton y no saben de qué sistema vienen los
// datos: cada sistema les arma estas filas. Acá, las del paquete de Meta4.
//   · `ganancias_tig`: una fila por legajo, pago e imputación, con los renglones que guardó Ganancias.
//     Los nombres son los de la vista de Ganancias de Meta4 (la hoja TIG del Control IG).
//   · `ganancias_tnm`: los conceptos del recibo de esos pagos, con el renglón al que va cada uno.
//
// Un renglón que no se sabe va en `null`, nunca en cero: el que lo usa tiene que decir que no lo sabe.

import { NECESIDADES_IMPUESTO } from './gananciasImpuesto.js';
import { NECESIDADES_VARIACIONES } from './gananciasVariaciones.js';
import { enOrdenDeCuenta } from './gananciasTablas.js';
import { RENGLONES, chequeoTotales, conceptosDeParte, leerRecibos, marcas, partes } from './meta4Ganancias.js';
import { fechaPaquete, numPaquete } from '../parsers/meta4PaqueteParser.js';

/** Renglones que en el acumulado largo se llaman igual que en la vista. */
const IGUALES = ['TOT_CON_IMP', 'IG_SEGURO_REMUN', 'IG_SEPELIO_REM', 'IG_O_DEDUC_REM', 'IG_DONAC_REMUN', 'IG_G_NO_IMP', 'IG_CONYUGE_REM', 'IG_HIJOS_REM', 'IG_OCARGAS_REM',
  'BASE_IMPUESTO', 'IMPUESTO_TOTAL', 'IG_CMASIS_REMUN', 'IMPUESTO', 'IG_CUOT_PRORRA', 'IG_RETIRO_REMUN', 'IG_TOT_C_IM_ST', 'IG_TOT_JUB_ST', 'IG_T_19032_ST', 'IG_TOT_OB_S_ST',
  'IG_DED_ESP', 'BASE_ANT_EMP', 'IG_PROR_AC', 'ACM_IMPUESTO', 'IMP_DED_HON_MED_ST', 'JUR_AP_VOLUNT', 'TOT_JUBILACION', 'TOT_LEY_19032', 'TOT_OBRA_SOC',
  'IG_DEB_CRED_BAN', 'TOT_OTRAS_DED', 'IG_ODEDU_NOREM', 'BASE_IMPON_SEX', 'IG_SAC_PRES', 'TOT_SAC_PRORRA', 'IG_RET_PRES', 'PREM_PROD_NG',
  'REM_ANT_EMP', 'IG_DED_ESP1', 'IG_DED_ESP2', 'IG_DEDPER_12', 'IMP_DICIEMBR_ST'];
/** Los que se llaman distinto según la base (vale el primero que exista) o son la suma de dos columnas. */
const DE_OTRAS = {
  IG_SERV_DOMES: [['IG_SERV_DOMES', 'DED_SER_DOM_ST']], GASTOS_EDUC: [['GASTOS_EDUC', 'IG_GASTOS_EDUC', 'GTOS_EDUC']], INT_CRED_HIPOT: [['INT_CRED_HIPOT', 'IMP_D_IN_HIP_ST']],
  IG_INDUMENTARIA: [['IG_INDUMENTARIA', 'IG_INDUMEN']], IG_SEGURO_MIXTO: [['IG_SEGURO_MIXTO', 'IG_SEGURO_MIXT']], IG_ALQUILER: [['IG_ALQUILER'], ['IG_ALQUILER_10']], RL_TOTAL_P_SAC: [['TOTAL_P_SAC']], RL_SAC_IMPO: [['SAC_IMPO']],
  PAGOS_A_CUENTA: [['IG_DEB_CRED_BAN']], RET_OTROS_EMP: [['IMP_ANT_EMP']],
  APORTES_OTROS_EMP: [['JUB_ANT_EMP'], ['L_19032_ANT_EMP'], ['SOC_ANT_EMP'], ['AD_O_SOC_ANT_EM']],
};
/** Sumas que sólo valen con todas sus columnas: si a la base le falta una, o no se sabe cuáles tiene, no se sabe cuánto tomó. */
const COMPLETAS = new Set(['APORTES_OTROS_EMP']);
const COLUMNAS = [...IGUALES.map(c => [c, [[c]]]), ...Object.entries(DE_OTRAS)];
/** Deducciones: una base que no tiene la columna no la usa, y ahí el cero es un dato. */
const DEDUCCIONES = new Set(['IG_SEGURO_REMUN', 'IG_SEPELIO_REM', 'IG_O_DEDUC_REM', 'IG_DONAC_REMUN', 'IG_CONYUGE_REM', 'IG_HIJOS_REM', 'IG_OCARGAS_REM', 'IG_CMASIS_REMUN', 'IG_RETIRO_REMUN',
  'IMP_DED_HON_MED_ST', 'JUR_AP_VOLUNT', 'IG_SEGURO_MIXTO', 'IG_ODEDU_NOREM', 'IG_INDUMENTARIA', 'IG_SERV_DOMES', 'GASTOS_EDUC', 'INT_CRED_HIPOT', 'IG_ALQUILER']);
const FECHAS = ['FECHA_PAGO_IG_ST', 'FECHA_BAJA'];
/** El concepto que graba lo tomado → el renglón de la vista. */
const RENGLON_DE = { 4999: 'TOT_CON_IMP', 6015: 'TOT_JUBILACION', 6017: 'TOT_LEY_19032', 6070: 'TOT_OTRAS_DED', 6040: 'TOT_OBRA_SOC', 5010: 'IMPUESTO' };
/** Una corrida de uno o dos legajos es una liquidación individual (el criterio del extractor del Control IG). */
const LEGAJOS_DE_UNA_INDIVIDUAL = 2;

/** El reintegro por trabajar en la casa entra en la base del tope aunque no pague Ganancias (el criterio del Control IG). */
const EN_CASA = /home\s*office|teletrabajo/i;
const BRUTO = RENGLONES.findIndex(r => r.tomado === '4999');

/** Total de la liquidación → la columna con lo que se dedujo por el recibo. */
const DEL_RECIBO = [['prepaga', 'RECIBO_1'], ['seguro', 'RECIBO_2'], ['sepelio', 'RECIBO_5']];
/** El concepto con el total del mes de la diferencia de plan de salud: sus componentes no suman a ningún total, así que se lee de su columna. */
const DIFERENCIA_PLAN = '7545';
/** El mismo descuento en las bases que no tienen ese total. Si nadie lo tuvo, no hay prepaga en el recibo; si alguien lo tuvo, no se sabe si se deduce. */
const DIFERENCIA_PLAN_SUELTA = '7110';
const ES_PLAN = /prepaga|plan (de )?(salud|m[eé]dico)/i;
/** Los totales que dicen qué haberes entran en la base del tope del 35 %. */
const DEL_TOPE = ['sac', 'prorratea', BRUTO];
/** De qué mes es un pago para Ganancias: a mes vencido, el de diciembre es de enero. */
const mesFiscal = (f) => (f.FECHA_PAGO_IG_ST ?? f.FEC_PAGO).slice(0, 7);

const usable = (t) => Array.isArray(t) && t.length > 0;

/**
 * Las percepciones que un legajo declaró en el F.572 del año, según lo importado en Meta4 (`siradig_retenciones`). Vale la última importación; si
 * ahí hay dos importes distintos no se sabe cuál es: null. El que no está en la tabla no declaró ninguna; sin la tabla no se sabe.
 */
function percepcionesDelF572(p) {
  let porLegajo = null;                  // se arma la primera vez que se pide
  return (legajo, anio) => {
    const tabla = p.tablas.siradig_retenciones;
    if (!usable(tabla) || !('TOT_OTRAS_RET' in tabla[0])) return null;
    if (!porLegajo) {
      porLegajo = new Map();
      for (const f of tabla) { const l = p.keyFn(f.ID_EMPLEADO); porLegajo.set(l, [...(porLegajo.get(l) || []), f]); }
    }
    const orden = (f) => `${f.FEC_PROCESO ?? ''}|${f.FEC_ULT_PRES ?? ''}`;
    const suyas = (porLegajo.get(legajo) || []).filter(f => [String(anio), ''].includes(String(f.ANIO ?? '').trim().split('.')[0]));
    const ultima = suyas.map(orden).sort().at(-1), importes = new Set(suyas.filter(f => orden(f) === ultima).map(f => numPaquete(f.TOT_OTRAS_RET)));
    importes.delete(0);                  // con más de un empleo viene una fila por cada uno, y el importe puede estar en una sola
    return importes.size > 1 ? null : importes.size ? [...importes][0] : 0;
  };
}

/**
 * @param {object} p - el paquete de Meta4 (`armarPaquete`)
 * @param {string} anio - 'AAAA'
 * @returns {{ ganancias_tig: Array<object>, ganancias_tnm: Array<object>|null, ganancias_sin_mirar: Array<object> }} sin `i_acumulado` no se
 *   sabe lo liquidado: `null`; `ganancias_sin_mirar` son las corridas que no le pagan a nadie
 */
export function filasDeGanancias(p, anio) {
  const diciembre = `${Number(anio) - 1}-12`, meses = p.mesesConPagos.filter(m => m.startsWith(anio) || m === diciembre);
  const existen = usable(p.tablas.rl_columnas) ? new Set(p.tablas.rl_columnas.map(r => String(r.columna ?? '').trim().toUpperCase())) : null;
  const cuil = new Map((p.tablas.empleados || []).map(r => [p.keyFn(r.ID_EMPLEADO), String(r.CUIL ?? '').trim() || null]));
  const fechas = new Map();              // 'legajo|pago|imputación|columna' → fecha
  for (const r of p.tablas.rl_fechas || []) {
    const c = String(r.columna ?? '').trim().toUpperCase();
    if (FECHAS.includes(c)) fechas.set(`${p.keyFn(r.legajo)}|${fechaPaquete(r.fec_pago)}|${fechaPaquete(r.fec_imputacion) ?? ''}|${c}`, fechaPaquete(r.valor));
  }
  const alta = (l, pago) => { const suyas = (p.fases.get(l) || []).map(f => f.alta).filter(Boolean).sort(); return suyas.filter(a => a <= pago).at(-1) ?? suyas[0] ?? null; };

  // Una corrida que ajusta sólo contribuciones se paga después e imputada a un pago ya hecho, y repite su cuenta de Ganancias a medias.
  // Tomada como la última del mes, la cuenta de todos se comparaba contra ella (D-207). No se mira si a nadie le trae plata y a esa
  // persona le trae contribuciones de un pago que ya cobró. La liquidación anual tampoco trae plata, pero no repite ninguno; y una
  // reliquidación que no retuvo ni devolvió no trae contribuciones: ésas se miran.
  const DE_PLATA = [p.col('neto'), 'IMPUESTO', 'TOT_CON_IMP'], corridaDe = (e) => `${e.pago}|${e.imput ?? ''}`, conPlata = new Set(), primerPago = new Map();
  for (const mes of p.col('neto') ? p.mesesConPagos : []) {
    for (const l of p.liquidados(mes)) for (const e of p.entradas(l, mes)) {
      if (!DE_PLATA.some(c => e.cols.get(c))) continue;
      const k = `${l}|${e.imput}`; conPlata.add(corridaDe(e));
      if (!primerPago.has(k) || e.pago < primerPago.get(k)) primerPago.set(k, e.pago);
    }
  }
  const deContribuciones = (p.tablas.conceptos || []).filter(c => /patronal|^contrib/i.test(c.NOMBRE_LARGO ?? '') && !/%|porcentaje/i.test(c.NOMBRE_LARGO)).map(c => String(c.N_ACUMULADO ?? '').trim().toUpperCase()).filter(Boolean);
  const sinNadie = new Map();            // corrida que no se mira → a cuántos les repite la cuenta
  const repite = (l, e) => p.col('neto') && e.imput && !conPlata.has(corridaDe(e)) && primerPago.get(`${l}|${e.imput}`) < e.pago && deContribuciones.some(c => e.cols.get(c));

  // ── Lo que Ganancias guardó ──────────────────────────────────────────────
  const tig = [], filaDe = new Map(), planDe = new Map();
  for (const mes of meses) {
    for (const l of p.liquidados(mes)) {
      const juntas = new Map();          // un pago puede venir en dos tipos de pago: es una sola fila
      for (const e of p.entradas(l, mes)) {
        if (repite(l, e)) { sinNadie.set(corridaDe(e), (sinNadie.get(corridaDe(e)) || 0) + 1); continue; }
        const k = `${l}|${e.pago}|${e.imput ?? ''}`;
        if (!juntas.has(k)) juntas.set(k, { e, cols: new Map() });
        for (const [c, v] of e.cols) juntas.get(k).cols.set(c, (juntas.get(k).cols.get(c) || 0) + v);
      }
      for (const [k, { e, cols }] of juntas) {
        const fila = { legajo: l, CUIL: cuil.get(l) ?? null, FEC_PAGO: e.pago, FEC_IMPUTACION: e.imput ?? null, TIPO_CORRIDA: null, ORDEN: null, FEC_ALTA_EMPLEADO: alta(l, e.pago) };
        for (const c of FECHAS) fila[c] = fechas.get(`${k}|${c}`) ?? null;
        if (!e.pago.startsWith(anio) && !mesFiscal(fila).startsWith(anio)) continue;   // diciembre, en un cliente que no paga a mes vencido
        for (const [nombre, de] of COLUMNAS) {
          // Con la lista de columnas de la base se distingue «no existe» de «vino en cero»; sin ella, sólo se sabe lo que trajo valor.
          const hay = de.map(xs => xs.find(c => (existen ? existen.has(c) : cols.has(c)))).filter(Boolean);
          fila[nombre] = hay.length && !(COMPLETAS.has(nombre) && !(existen && hay.length === de.length)) ? Math.round(hay.reduce((t, c) => t + (cols.get(c) || 0), 0) * 10000) / 10000 : existen && DEDUCCIONES.has(nombre) ? 0 : null;
        }
        tig.push(fila);
        filaDe.set(k, fila);
        planDe.set(k, cols.get(p.colConcepto(DIFERENCIA_PLAN)) || 0);
      }
    }
  }
  // Qué tipo de corrida es cada pago y su orden en el mes.
  const porPago = new Map();
  for (const f of tig) porPago.set(f.FEC_PAGO, [...(porPago.get(f.FEC_PAGO) || []), f]);
  const orden = new Map();
  for (const [pago, filas] of [...porPago].sort(([a], [b]) => a.localeCompare(b))) {
    const mes = pago.slice(0, 7);
    orden.set(mes, (orden.get(mes) || 0) + 1);
    const tipo = new Set(filas.map(f => f.legajo)).size <= LEGAJOS_DE_UNA_INDIVIDUAL ? 'individual' : filas.some(f => f.IMPUESTO || f.IMPUESTO_TOTAL || f.BASE_IMPUESTO || f.IG_G_NO_IMP) ? 'principal' : 'sin impuesto';
    for (const f of filas) { f.TIPO_CORRIDA = tipo; f.ORDEN = orden.get(mes); }
  }
  // La fecha que ordena los pagos del mes. Si a uno le falta la de Ganancias, ese mes de esa persona va por fecha de pago: son dos escalas distintas.
  const sinFecha = new Set(tig.filter(f => !f.FECHA_PAGO_IG_ST).map(f => `${f.legajo}|${f.FEC_PAGO.slice(0, 7)}`));
  for (const f of tig) f.CUENTA = sinFecha.has(`${f.legajo}|${f.FEC_PAGO.slice(0, 7)}`) ? null : f.FECHA_PAGO_IG_ST;

  // Los pagos en orden, y si de cada uno se conoce el año desde el principio: si no, lo acumulado antes de él no se sabe.
  const enOrden = [...filaDe].sort(([, a], [, b]) => enOrdenDeCuenta(a, b) || String(a.FEC_IMPUTACION).localeCompare(String(b.FEC_IMPUTACION)));
  // El año está completo si en cada mes de pago hubo una corrida con la cuenta, desde enero (a mes vencido, desde diciembre) o desde el que
  // ingresó, hasta el anterior al pago. Uno especial de un par de legajos no alcanza, salvo que la empresa tuviera sólo esos.
  const pagoDe = (f) => f.FEC_PAGO.slice(0, 7), principales = tig.filter(f => f.TIPO_CORRIDA === 'principal'), mira = principales.length ? principales : tig;
  const conCorrida = new Set(principales.map(pagoDe));
  // Hay empresas que le pagan a mes vencido a un grupo solo: se mira el primer mes de cada uno, que es el que dice si le falta el pago de
  // diciembre, y a la mayoría si de él hay un mes solo o si en ese mes tuvo mitad y mitad.
  const vencidos = (fs) => fs.filter(f => mesFiscal(f) > pagoDe(f)).length, aVencido = (fs) => (vencidos(fs) === fs.length / 2 ? undefined : vencidos(fs) > fs.length / 2);
  const deTodos = aVencido(mira) ?? false, deCadaUno = new Map();
  for (const f of mira) deCadaUno.set(f.legajo, [...(deCadaUno.get(f.legajo) || []), f]);
  const vencidoDe = new Map([...deCadaUno].filter(([, fs]) => new Set(fs.map(pagoDe)).size > 1).map(([l, fs]) => [l, aVencido(fs.filter(f => pagoDe(f) === fs.map(pagoDe).sort()[0]))]));
  const activos = (m) => [...p.fases.values()].filter(fs => fs.some(x => x.alta && x.alta <= `${m}-31` && (!x.baja || x.baja >= `${m}-01`))).length;
  for (const m of new Set(tig.map(pagoDe))) if (activos(m) <= LEGAJOS_DE_UNA_INDIVIDUAL) conCorrida.add(m);
  const ingreso = (l) => (p.fases.get(l) || []).filter(x => x.alta && (!x.baja || x.baja >= `${anio}-01-01`)).map(x => x.alta).sort()[0] ?? '';
  const completo = (f) => {
    const inicio = vencidoDe.get(f.legajo) ?? deTodos ? diciembre : `${anio}-01`, alta = ingreso(f.legajo).slice(0, 7);
    for (let m = alta > inicio ? alta : inicio; m < pagoDe(f); m = m === diciembre ? `${anio}-01` : `${anio}-${String(Number(m.slice(5)) + 1).padStart(2, '0')}`) if (!conCorrida.has(m)) return false;
    return true;
  };
  for (const f of tig) f.DESDE_EL_PRINCIPIO = completo(f);

  // Un bono se reparte en el año. En unas bases la cuota del mes vuelve a venir en cada pago; en otras viene sólo en el pago del bono y
  // después se suma a un acumulado que no la trae todavía. Acá queda siempre igual: la cuota del mes, y el acumulado con ella adentro.
  if (tig.some(f => f.IG_PROR_AC)) {
    const antes = new Map();             // 'legajo|año' → lo repartido hasta el pago anterior
    for (const [, f] of enOrden) {
      const k = `${f.legajo}|${mesFiscal(f).slice(0, 4)}`, venia = f.IG_PROR_AC || 0, hasta = venia + (f.IG_CUOT_PRORRA || 0);
      if (!hasta && !f.IG_TOT_C_IM_ST) continue;                  // un pago sin la cuenta de Ganancias no dice nada de lo repartido
      f.IG_PROR_AC = hasta;
      // En una final el bono pasa entero al bruto: no es una cuota negativa.
      f.IG_CUOT_PRORRA = !hasta && f.FECHA_BAJA ? 0 : !antes.has(k) && venia && !completo(f) ? null : hasta - (antes.get(k) || 0);
      antes.set(k, hasta);
    }
  } else if (new Set(tig.filter(f => f.IG_CUOT_PRORRA).map(f => f.FEC_PAGO.slice(0, 7))).size === 1) {
    // El mes en que se paga el bono todavía no se sabe cuál de las dos bases es: la cuota es lo único repartido, y es de la corrida.
    for (const f of tig) if (f.IG_CUOT_PRORRA) f.IG_PROR_AC = f.IG_CUOT_PRORRA;
  }

  // ── Lo liquidado, con el renglón de cada concepto ────────────────────────
  const ganancias_sin_mirar = [...sinNadie].map(([k, legajos]) => ({ pago: k.slice(0, 10), legajos }));
  if (!usable(p.tablas.i_acumulado) || !usable(p.tablas.normas)) return { ganancias_tig: tig, ganancias_tnm: null, ganancias_sin_mirar };
  const { recibos, tipos } = leerRecibos(p, anio);
  if (tig.some(f => f.FEC_PAGO.startsWith(diciembre))) for (const [k, items] of leerRecibos(p, diciembre).recibos) recibos.set(k, items);
  const marcasDe = new Map(meses.map(m => [m, marcas(p, m)]));
  const tnm = [], cobrado = new Map(), gravado = new Map(), descontado = new Map(), sinBase = new Set();
  for (const [k, items] of recibos) {
    if (!filaDe.has(k)) continue;        // el pago se borró, o es de otra empresa
    const [legajo, fec_pago, imput] = k.split('|'), m = marcasDe.get(fec_pago.slice(0, 7));
    const renglonDe = (cod) => {
      for (const [i, r] of RENGLONES.entries()) {
        if (r.total) { if (m.suma(cod, i)) return RENGLON_DE[r.tomado]; continue; }
        const parte = partes(r).find(x => conceptosDeParte(p, x, items, (c, y) => tipos.get(c) === 'D' && m.esAjuste(c, y)).includes(cod));
        if (parte) return RENGLON_DE[parte.tomado];
      }
      return null;
    };
    for (const [codigo, importe] of items) {
      // El tope del 35 % es sobre lo que se cobró en el mes: el bono y el aguinaldo van enteros, no por cuotas.
      if (tipos.get(codigo) === 'H' && importe && !m.hayNorma(codigo)) sinBase.add(k);
      if (tipos.get(codigo) === 'H' && DEL_TOPE.some(t => m.suma(codigo, t))) gravado.set(k, (gravado.get(k) || 0) + importe);
      if (tipos.get(codigo) === 'H' && (DEL_TOPE.some(t => m.suma(codigo, t)) || EN_CASA.test(p.nombreConcepto(codigo)))) cobrado.set(k, (cobrado.get(k) || 0) + importe);
      // El seguro de vida y el de sepelio que salen del recibo se deducen aunque no estén en el F.572 (Control IG, D-052).
      for (const [t, col] of DEL_RECIBO) if (tipos.get(codigo) === 'D' && m.suma(codigo, t)) descontado.set(`${k}|${col}`, (descontado.get(`${k}|${col}`) || 0) + importe);
      tnm.push({ legajo, fec_pago, fec_imputacion: imput || null, codigo, nombre: p.nombreConcepto(codigo), tipo: tipos.get(codigo), renglon: renglonDe(codigo), es_sac: m.suma(codigo, 'sac'), importe });
    }
  }
  // Lo descontado en el recibo va acumulado en el año. No se sabe si el paquete no arranca en enero, si falta el recibo de un pago
  // o si la base no tiene ese total.
  const colPlan = p.colConcepto(DIFERENCIA_PLAN), suelta = p.colConcepto(DIFERENCIA_PLAN_SUELTA);
  const otroPlan = tnm.some(r => r.importe && r.tipo === 'D' && r.codigo !== DIFERENCIA_PLAN && ES_PLAN.test(r.nombre)) || (!!suelta && [...p.todasLasEntradas()].some(e => e.cols.get(suelta)));
  const hayTotal = (t, f) => (t !== 'prepaga' ? marcasDe.get(f.FEC_PAGO.slice(0, 7)).hayTotal(t) : colPlan ? marcasDe.get(f.FEC_PAGO.slice(0, 7)).hayTotal(t) && !(suelta && otroPlan) : !!suelta && !otroPlan);
  const suma = new Map();                // 'legajo|columna' → lo descontado, o null desde el pago en que se dejó de saber
  for (const [k, f] of enOrden) {
    for (const [t, col] of DEL_RECIBO) {
      const q = `${f.legajo}|${col}`, sabe = completo(f) && hayTotal(t, f) && (recibos.has(k) || !f.TOT_CON_IMP);
      suma.set(q, sabe && suma.get(q) !== null ? (suma.get(q) || 0) + (t === 'prepaga' ? planDe.get(k) || 0 : descontado.get(`${k}|${col}`) || 0) : null);
      f[col] = suma.get(q) === null ? null : Math.round(suma.get(q) * 100) / 100;
    }
  }
  // El tope es del pago: si trae algo imputado a otro mes, lo cobrado va entero en la imputación del mes, que es la que retiene.
  for (const [k, f] of filaDe) f.GRAVADO_RECIBO = gravado.get(k) || 0;
  for (const [k, f] of filaDe) if (!recibos.has(k) || !DEL_TOPE.every(marcasDe.get(f.FEC_PAGO.slice(0, 7)).hayTotal)) sinBase.add(k);
  const pagos = new Map();
  for (const [k, f] of enOrden) {
    const q = `${f.legajo}|${f.FEC_PAGO}`;
    pagos.set(q, [...(pagos.get(q) || []), [k, f]]);
  }
  for (const suyas of pagos.values()) {
    // Un retroactivo puede quedar último en el orden de Ganancias: primero se busca la del mes de pago (D-206).
    const imputada = (prueba) => suyas.findLast(([, f]) => prueba(String(f.FEC_IMPUTACION || f.FEC_PAGO).slice(0, 7), f.FEC_PAGO.slice(0, 7)));
    const sabe = suyas.every(([k]) => !sinBase.has(k)), [, ultima] = imputada((i, m) => i === m) || imputada((i, m) => i < m) || suyas.at(-1);
    for (const [, f] of suyas) f.BRUTO_TOPE = sabe ? 0 : null;
    if (sabe) ultima.BRUTO_TOPE = suyas.reduce((t, [k]) => t + (cobrado.get(k) || 0), 0);
    ultima.BASE_TOPE_SISTEMA = suyas.some(([, f]) => f.RL_TOTAL_P_SAC === null) ? null : suyas.reduce((t, [, f]) => t + f.RL_TOTAL_P_SAC, 0);
  }
  return { ganancias_tig: tig, ganancias_tnm: tnm, ganancias_sin_mirar };
}

// ── Los dos controles, con el paquete de Meta4 ──────────────────────────────

const DE_META4 = ['acumulado_largo', 'i_acumulado', 'conceptos', 'totales', 'normas', 'rl_fechas'];
/** Las columnas del acumulado sin las que no hay cuenta. Con otro nombre en la base, el control lo dice y no corre. */
const IMPRESCINDIBLES = ['IG_TOT_C_IM_ST', 'IG_TOT_JUB_ST', 'IG_RET_PRES', 'IG_G_NO_IMP', 'BASE_IMPUESTO', 'IMPUESTO_TOTAL', 'ACM_IMPUESTO', 'IMPUESTO'];
const chequeoColumnas = (p) => {
  if (!usable(p.tablas.rl_columnas)) return null;
  const hay = new Set(p.tablas.rl_columnas.map(r => String(r.columna ?? '').trim().toUpperCase()));
  const faltan = IMPRESCINDIBLES.filter(c => !hay.has(c));
  return faltan.length ? `el acumulado de esta base no tiene ${faltan.join(', ')}: ahí Ganancias guarda lo que calculó` : null;
};
const mesesAntes = (p, period) => p.mesesConPagos.some(m => m < period && m.slice(0, 4) === period.slice(0, 4));
const OPCIONALES = [
  { tabla: 'fases_alta', falta: p => !p.tablas.fases_alta, sinElla: 'no informa la fecha de ingreso de cada legajo' },
  { tabla: 'rl_columnas', falta: p => !p.tablas.rl_columnas, sinElla: 'no distingue la deducción que la base no usa de la que vino en cero: puede haber legajos sin comparar' },
];
const SIN_CUIL = { tabla: 'empleados', falta: p => !p.tablas.empleados, sinElla: 'no identifica el CUIL de cada legajo, necesario para buscar su F.572' };

/** Lo que necesitan los dos controles que rehacen o comparan la cuenta, en cada sistema. */
export const NECESIDADES_RECALCULO = {
  m4p_ganancias_impuesto: { ...NECESIDADES_IMPUESTO.m4p_ganancias_impuesto, tablas: DE_META4, meses: 1, chequeos: [chequeoTotales, chequeoColumnas], tambienLee: ['empleados', 'siradig_retenciones'], opcionales: [...OPCIONALES, SIN_CUIL], enAxton: NECESIDADES_IMPUESTO.m4p_ganancias_impuesto },
  m4p_ganancias_variaciones: { ...NECESIDADES_VARIACIONES.m4p_ganancias_variaciones, tablas: DE_META4, meses: 1, tambienLee: ['empleados'], opcionales: OPCIONALES, enAxton: NECESIDADES_VARIACIONES.m4p_ganancias_variaciones,
    chequeos: [chequeoTotales, chequeoColumnas, (p, period) => (mesesAntes(p, period) ? null : period.endsWith('-01') ? 'enero es el primer mes del año de Ganancias: no hay contra qué comparar' : 'el paquete no trae ningún mes anterior del mismo año')] },
};

const armadas = new WeakMap();           // el paquete → año → filas: los dos controles leen las mismas
/** Un control que lee las filas de Ganancias, con las del paquete si es de Meta4. En Axton ya vienen armadas. */
export function conFilasDeGanancias(calcular) {
  return (p, period, notasBase, mapping) => {
    if (mapping.carga?.sistema === 'axton' || p.tablas.ganancias_tig) return calcular(p, period, notasBase, mapping);
    const anio = period.slice(0, 4);
    if (!armadas.has(p)) armadas.set(p, new Map());
    if (!armadas.get(p).has(anio)) armadas.get(p).set(anio, filasDeGanancias(p, anio));
    // Hereda del paquete en vez de copiarlo: lo demás se lee del original, y sólo si se usa.
    const con = (deBase, propio) => Object.assign(Object.create(deBase), propio);
    const { ganancias_sin_mirar, ...filas } = armadas.get(p).get(anio);
    const notas = ganancias_sin_mirar.filter(c => c.pago.startsWith(period)).sort((x, y) => x.pago.localeCompare(y.pago))
      .map(c => `La corrida del ${c.pago.split('-').reverse().join('/')} no se miró en ${c.legajos} ${c.legajos === 1 ? 'legajo' : 'legajos'}: no le paga ni le retiene a nadie, sólo ajusta contribuciones de un pago ya hecho.`);
    return calcular(con(p, { tablas: con(p.tablas, filas), percepcionesDeclaradas: percepcionesDelF572(p), importadoDelF572: () => p.tablas.siradig_retenciones || [] }), period, [...(notasBase || []), ...notas], mapping);
  };
}
