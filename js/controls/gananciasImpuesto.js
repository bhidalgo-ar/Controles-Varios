// gananciasImpuesto.js — Ganancias: el impuesto recalculado (`m4p_ganancias_impuesto`)
//
// La parte «Impuesto» del Control IG de Guille, igual para los dos sistemas: rehace la cuenta de cada persona con las tablas de
// ARCA y dice en qué paso se separa de la del sistema (ganancia sujeta, impuesto determinado, retención del mes).
//
// Lo que tomó el sistema llega en `ganancias_tig`: una fila por legajo, pago e imputación, con los nombres de columna del
// acumulado de Ganancias de Meta4. La llena el paquete de Meta4 o el lector de Axton (`axtonGananciasTig.js`): acá no se
// nombra ningún reporte. Lo que declaró el empleado sale del ZIP del F.572, que es de ARCA.
//
// La cuenta se hace dos veces, y son preguntas distintas:
//   1. con las deducciones que tomó el sistema: ¿están bien las tablas, la suma y la retención?
//   2. con las que el empleado declaró en el F.572: ¿son esas las que tenía que tomar?
//
// Reglas que no se pueden perder:
//   · Un dato que falta nunca vale cero. Un importe en null en una columna que la cuenta necesita deja a la persona sin comparar.
//   · La primera cuenta sola nunca alcanza para dar por bueno a alguien: las deducciones salen del mismo sistema. Sin su F.572
//     queda dicho cuántos son y el control no cierra en verde.
//   · Cada diferencia dice en qué rubro está. La que no se puede abrir en rubros se dice así.
//
// Este archivo NO importa `meta4Paquete.js` (ése lo importa a éste).

import { accumulatedToMonth, onlyDigits } from '../parsers/siradigXmlParser.js';
import { RUBROS_SIRADIG, expectedDependents } from './siradigArca.js';
import { ANUAL, FINAL_PRIMER_SEMESTRE, GANANCIAS_POR_ANIO, JULIO_SIN_TABLA_NUEVA, TABLAS, deduccionesDeTabla, enOrdenDeCuenta, esAnual, impuestoDeEscala, ultimoMes } from './gananciasTablas.js';
import { presentacionesDelZip } from './siradigZip.js';
import { legajosDeFilas } from './consolidate.js';
import { formatAmount as fmtNum } from '../utils/currency.js';
import { fechaPaquete } from '../parsers/meta4PaqueteParser.js';

/** A un peso: absorbe los centavos del coeficiente que usa Meta4 contra la tabla publicada. */
/** Un pago que le retiene o le devuelve a uno de cada diez o menos no es el que retiene. */
const CASI_NADIE = 0.1;
/** Lo que se puede correr de un mes a otro el día de un mismo pago. */
const DIAS_DE_CORRIMIENTO = 4;
const TOL = 1;
const TOPE_RETENCION = 0.35;             // art. 7 de la RG 4003
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

const centavos = (v) => Math.round(v * 100) / 100 || 0;
const pesos = (v) => fmtNum(centavos(v));
const difiere = (v) => Math.abs(v) > TOL;
const plural = (n, uno, muchos) => `${n} ${n === 1 ? uno : muchos}`;
const lista = (xs, max = 6) => `${xs.slice(0, max).join('; ')}${xs.length > max ? `; y ${xs.length - max} más` : ''}`;
const porNumero = (a, b) => String(a).localeCompare(String(b), 'es', { numeric: true });
const fechaCorta = (iso) => String(iso).slice(0, 10).split('-').reverse().join('/');
const mesDe = (fecha) => (fecha ? Number(String(fecha).slice(5, 7)) : null);
const nombreTabla = (mes) => ({ [ANUAL]: 'la liquidación anual', [FINAL_PRIMER_SEMESTRE]: 'una liquidación final del primer semestre', [JULIO_SIN_TABLA_NUEVA]: 'siete meses de la tabla del primer semestre' }[mes] || MESES[mes - 1]);

/**
 * Cada grupo de deducciones: los tipos del F.572 que lo forman y las columnas donde quedó lo que tomó el sistema.
 * `soloAnual`: la RG 4003 (Anexo II, ap. D) la admite en la liquidación anual o en la final, no mes a mes.
 */
const GRUPOS = [
  { tipos: ['1'], cols: ['IG_CMASIS_REMUN'], nombre: 'Prepaga' },
  { tipos: ['2'], cols: ['IG_SEGURO_REMUN'], nombre: 'Seguro de vida', soloAnual: true },
  { tipos: ['3'], cols: ['IG_DONAC_REMUN'], nombre: 'Donaciones' },
  { tipos: ['4'], cols: ['INT_CRED_HIPOT'], nombre: 'Intereses de préstamo hipotecario' },
  { tipos: ['5'], cols: ['IG_SEPELIO_REM'], nombre: 'Gastos de sepelio' },
  { tipos: ['7'], cols: ['IMP_DED_HON_MED_ST'], nombre: 'Honorarios médicos', soloAnual: true },
  { tipos: ['8'], cols: ['IG_SERV_DOMES'], nombre: 'Personal doméstico' },
  { tipos: ['21'], cols: ['IG_INDUMENTARIA'], nombre: 'Indumentaria' },
  { tipos: ['22', '33', '34'], cols: ['IG_ALQUILER'], nombre: 'Alquileres' },
  { tipos: ['23'], cols: ['IG_SEGURO_MIXTO'], nombre: 'Seguros mixtos', soloAnual: true },
  { tipos: ['24'], cols: ['IG_RETIRO_REMUN'], nombre: 'Seguro de retiro', soloAnual: true },
  { tipos: ['32'], cols: ['GASTOS_EDUC'], nombre: 'Gastos de educación' },
  // Las dos columnas de «otras» se miran juntas: según la base, la cuota sindical y el tipo 99 quedan en una o en la otra.
  { tipos: ['9', '10', '11', '25', '99'], cols: ['IG_O_DEDUC_REM', 'IG_ODEDU_NOREM'], nombre: 'Cuota sindical y otras deducciones', conSindical: true },
];
/** Tope del 5 % de la ganancia neta, calculada antes de estas tres. */
const AL_CINCO = new Set(['1', '3', '7']);
/** Sin detalle por mes en el F.572, y se deducen igual: se toma el total declarado, como hacen los sistemas. */
const SIN_MES = new Set(['9', '10', '11', '25']);
const MOTIVOS_99 = new Set(['1', '2', '7', '8']);   // ANSES, cajas provinciales, complementarias y fondos compensadores
const NO_DEDUCIBLES = new Set(['11', '25']);

/** Columnas sin las que la cuenta no se puede hacer. */
const NECESARIAS = {
  IG_TOT_C_IM_ST: 'el bruto acumulado', IG_TOT_JUB_ST: 'la jubilación acumulada', IG_T_19032_ST: 'la ley 19.032 acumulada', IG_TOT_OB_S_ST: 'la obra social acumulada',
  IG_RET_PRES: 'los aportes sobre el SAC presunto', BASE_IMPUESTO: 'la ganancia sujeta a impuesto', IMPUESTO_TOTAL: 'el impuesto determinado',
  ACM_IMPUESTO: 'lo retenido en el año', IMPUESTO: 'la retención del mes', IG_G_NO_IMP: 'el mínimo no imponible',
};

export const NECESIDADES_IMPUESTO = {
  m4p_ganancias_impuesto: { tablas: ['ganancias_tig'], meses: 0, anclas: [], chequeos: [], tambienLee: ['ganancias_tnm', 'siradig_deducciones'], opcionales: [], pide: [], archivos: [], archivosOpcionales: { siradig: 'no comprueba las deducciones, las cargas de familia ni los otros empleos: falta el ZIP del F.572' } },
};
export const TITULOS_IMPUESTO = { m4p_ganancias_impuesto: 'Ganancias: el impuesto recalculado' };

// ── La cuenta ────────────────────────────────────────────────────────────────

/**
 * De la ganancia bruta al impuesto determinado, con las tablas de ARCA del mes.
 * La deducción especial se recorta para no dar una ganancia negativa: por debajo de cero no hay impuesto igual.
 * @param {{ anio: number, mes: number, bruto: number, aportes: number, generales: number, cargas: number }} e
 */
export function recalcular({ anio, mes, bruto, aportes, generales, cargas }) {
  const t = deduccionesDeTabla(anio, mes);
  if (!t) return null;
  const doceava = centavos((t.minimo + t.dedEspecial + cargas) / 12);
  const antes = bruto - aportes - generales - t.minimo - cargas - doceava;
  const sujeta = centavos(Math.max(0, antes - Math.max(0, Math.min(t.dedEspecial, antes))));
  return { minimo: t.minimo, dedEspecial: t.dedEspecial, doceava, sujeta, determinado: impuestoDeEscala(anio, mes, sujeta) };
}

/**
 * Cómo guarda cada base de Meta4 el bruto y los aportes acumulados (medido por el Control IG en las 16 bases). En Axton es siempre «normal».
 *   normal: ya incluyen la corrida · aportes_sin_mes: a los aportes les falta el mes · sin_corrida: a los dos les falta la corrida
 *   sin_corrida_ni_sindical: también a la cuota sindical acumulada le falta la del mes
 */
const MODOS = ['normal', 'aportes_sin_mes', 'sin_corrida', 'sin_corrida_ni_sindical'];
const AFILIADOS_QUE_PRUEBAN = 3;
function brutoYAportes(r, modo) {
  let bruto = r.IG_TOT_C_IM_ST, aportes = r.IG_TOT_JUB_ST + r.IG_T_19032_ST + r.IG_TOT_OB_S_ST;
  if (modo !== 'normal') {
    const delMes = [r.TOT_JUBILACION, r.TOT_LEY_19032, r.TOT_OBRA_SOC];
    if (delMes.some(v => v === null || v === undefined)) return null;
    aportes += delMes.reduce((a, v) => a + v, 0);
  }
  if (modo.startsWith('sin_corrida')) bruto += (r.TOT_CON_IMP || 0) + (r.IG_SAC_PRES || 0) + (r.IG_PROR_AC || 0);
  return { bruto, aportes: aportes + r.IG_RET_PRES };
}
const tomadoDe = (r, g) => (g.cols.every(c => r[c] === null || r[c] === undefined) ? null : g.cols.reduce((a, c) => a + (r[c] || 0), 0));
const cargasDe = (r) => (r.IG_CONYUGE_REM || 0) + (r.IG_HIJOS_REM || 0) + (r.IG_OCARGAS_REM || 0);
const faltantes = (r) => Object.keys(NECESARIAS).filter(c => r[c] === null || r[c] === undefined);
const calculo = (r) => ['IMPUESTO_TOTAL', 'BASE_IMPUESTO', 'IMPUESTO', 'IG_G_NO_IMP'].some(c => r[c]);
/** Un retroactivo o una corrida sin impuesto no se controla como la última del mes: no sigue la cuenta. */
const controlable = (r) => String(r.FEC_PAGO).slice(0, 7) === String(r.FEC_IMPUTACION || r.FEC_PAGO).slice(0, 7) && !/sin impuesto/i.test(r.TIPO_CORRIDA || '');
const mesFiscal = (r) => mesDe(r.FECHA_PAGO_IG_ST);
const delMesFiscal = (r) => String(r.FECHA_PAGO_IG_ST || r.FEC_PAGO).slice(0, 7);
const usoMinimoDe = (r, anio, mes) => !difiere(r.IG_G_NO_IMP - deduccionesDeTabla(anio, mes).minimo);
/** Se paga antes de julio: la tabla del segundo semestre no está publicada y no se le puede pedir al sistema. */
const antesDeJulio = (r) => mesDe(r.FEC_PAGO) <= 6;
/** La tabla del mes de Ganancias de un pago. */
const tablaDelMes = (r, anio) => (mesFiscal(r) === 7 && antesDeJulio(r) && !usoMinimoDe(r, anio, 7) ? JULIO_SIN_TABLA_NUEVA : mesFiscal(r));

/** La cuenta con las deducciones que tomó el sistema. */
function conLoTomado(r, mes, anio, modo) {
  const ba = brutoYAportes(r, modo);
  if (!ba) return null;
  const delMes = modo === 'sin_corrida_ni_sindical' ? r.TOT_OTRAS_DED || 0 : 0;
  return recalcular({ anio, mes, ...ba, generales: delMes + GRUPOS.reduce((a, g) => a + (tomadoDe(r, g) || 0), 0), cargas: cargasDe(r) });
}

/**
 * El modo con el que cierran más filas del archivo: cada base guarda el acumulado de una sola manera. Si el sistema lo sabe, lo dice en
 * `MODO_ACUM` y no se adivina: un error parejo de toda la nómina se confundiría con otra manera de guardar.
 */
function elegirModo(filas, anio) {
  const dicho = filas.find(r => r.MODO_ACUM)?.MODO_ACUM;
  if (dicho) return dicho;
  const cierran = (modo) => filas.filter(r => {
    if (faltantes(r).length || !calculo(r) || !controlable(r) || !mesFiscal(r)) return false;
    const c = conLoTomado(r, tablaDelMes(r, anio), anio, modo);
    return c && !difiere(c.sujeta - Math.max(0, r.BASE_IMPUESTO));
  });
  const [[mejor], [segundo]] = MODOS.map(m => [m, cierran(m)]).sort((a, b) => b[1].length - a[1].length);
  // Que falte la cuota sindical sólo se ve en los afiliados que pagan: con un par, puede ser un error de esas personas.
  const igual = new Set(cierran(segundo)), pruebanlo = new Set(cierran(mejor).filter(r => !igual.has(r)).map(r => r.legajo));
  return mejor === 'sin_corrida_ni_sindical' && pruebanlo.size < AFILIADOS_QUE_PRUEBAN ? segundo : mejor;
}
/**
 * ¿Lo retenido en el año ya incluye la corrida? Unas bases lo guardan de una manera y otras de la otra: se mira con cuál llegan más
 * filas al impuesto determinado. Las que no llegan (por el tope) no opinan. `RETENIDO_ANTES`, si el sistema lo informa, evita la cuenta.
 */
function acumuladoIncluyeCorrida(filas) {
  const con = filas.filter(r => r.IMPUESTO && (r.IMPUESTO_TOTAL ?? null) !== null && (r.ACM_IMPUESTO ?? null) !== null);
  const incluye = con.filter(r => !difiere(r.ACM_IMPUESTO - r.IMPUESTO_TOTAL)).length, no = con.filter(r => !difiere(r.ACM_IMPUESTO + r.IMPUESTO - r.IMPUESTO_TOTAL)).length;
  // Nadie llega: si a alguien le retuvieron más que todo lo acumulado, la corrida no está adentro.
  return incluye !== no ? incluye > no : !con.some(r => r.IMPUESTO > r.ACM_IMPUESTO + TOL);
}
/**
 * Lo que retuvo otro empleador se resta siempre, pero unas bases ya lo traen sumado a lo retenido en el año y otras lo guardan aparte. En las
 * segundas se suma acá, salvo en la fila que cierra sin sumarlo: la liquidación anual lo puede traer adentro.
 */
function conElOtroEmpleador(filas, incluyeCorrida) {
  const con = filas.filter(r => r.RETENIDO_ANTES === undefined && r.RET_OTROS_EMP && (r.IMPUESTO_TOTAL || r.IMPUESTO) && (r.IMPUESTO_TOTAL ?? null) !== null && (r.IMPUESTO ?? null) !== null && (r.ACM_IMPUESTO ?? null) !== null);
  const resto = (r) => r.IMPUESTO_TOTAL - (incluyeCorrida ? 0 : r.IMPUESTO) - r.ACM_IMPUESTO;
  const adentro = new Set(con.filter(r => !difiere(resto(r))));
  if (con.filter(r => !difiere(resto(r) - r.RET_OTROS_EMP)).length <= adentro.size) return filas;
  return filas.map(r => (!r.RET_OTROS_EMP || (r.ACM_IMPUESTO ?? null) === null || adentro.has(r) ? r : { ...r, ACM_IMPUESTO: r.ACM_IMPUESTO + r.RET_OTROS_EMP }));
}

// ── Lo que declaró el empleado ───────────────────────────────────────────────

/** Lo que la cuenta usa del otro empleo. Cualquier otro importe que se declare ahí deja a la persona sin comparar. */
const DEL_OTRO_EMPLEO = new Set(['ganBrut', 'retribNoHab', 'sac', 'sind', 'retGan', 'segSoc', 'segSocANSES', 'segSocCajas', 'obraSoc']);
/**
 * La fecha de la última presentación que el sistema tiene importada, por CUIL y por legajo. Sin la tabla no se sabe, y no cambia nada.
 * Alcanza con una de las tablas de lo importado: todas traen la misma presentación (Meta4 la deja en `importadoDelF572`).
 */
function presentacionesImportadas(p, anio) {
  const fechas = new Map();
  for (const f of p.importadoDelF572 ? p.importadoDelF572() : p.tablas.siradig_deducciones || []) {
    const fecha = fechaPaquete(f.FEC_ULT_PRES);
    if (!fecha || ![String(anio), ''].includes(String(f.ANIO ?? '').trim().split('.')[0])) continue;
    for (const k of [onlyDigits(f.CUIL), `legajo ${p.keyFn(f.ID_EMPLEADO)}`]) if (k && fecha > (fechas.get(k) || '')) fechas.set(k, fecha);
  }
  return fechas;
}
/**
 * El F.572 del ZIP, contra el que tiene importado el sistema y contra la fecha del pago. `motivo`: no es el que usó y no se compara. `aclara`:
 * se compara, porque no se sabe cuál usó, y se dice.
 */
function cualF572(x, importada, pago) {
  if (!x?.date) return { motivo: null, aclara: '' };
  const masNuevo = !!importada && importada > x.date;
  if (masNuevo && importada <= pago) return { motivo: `el F.572 del ZIP es del ${fechaCorta(x.date)} y el sistema tiene importado uno del ${fechaCorta(importada)}. Bajá de nuevo el ZIP de ARCA`, aclara: '' };
  return { motivo: null, aclara: masNuevo ? ` El F.572 del ZIP es del ${fechaCorta(x.date)} y el sistema tiene importado uno más nuevo, del ${fechaCorta(importada)}.` : x.date > pago ? ` El F.572 es del ${fechaCorta(x.date)}: fijate si ya estaba cuando se liquidó.` : '' };
}

/** Otros empleos del F.572 hasta el mes, sin los que son de otra empresa del mismo cliente que ya está en el archivo. */
function otrosEmpleos(x, m, propias) {
  const t = { n: 0, bruto: 0, sindical: 0, retenido: 0, aportes: 0, otros: new Set() };
  for (const o of x.otherJobs) {
    if (propias.has(o.cuit)) continue;
    t.n++;
    for (const [k, d] of Object.entries(o.byMonth)) {
      if (Number(k) > m) continue;
      t.bruto += (d.ganBrut || 0) + (d.retribNoHab || 0) + (d.sac || 0);
      t.sindical += d.sind || 0; t.retenido += d.retGan || 0; 
      t.aportes += (d.segSoc || 0) + (d.segSocANSES || 0) + (d.segSocCajas || 0) + (d.obraSoc || 0);   // ARCA informa la jubilación en dos campos: ANSES y otras cajas
      for (const [campo, v] of Object.entries(d)) if (v && !DEL_OTRO_EMPLEO.has(campo)) t.otros.add(campo);
    }
  }
  return t;
}

/**
 * Lo que correspondía deducir por el F.572, grupo por grupo, con el tope de cada uno.
 * @param {number} baseAntes bruto menos aportes: de ahí sale el tope del 5 %
 * @param {(g: object) => number|null} tomado lo que tomó el sistema de ese grupo
 * @param {object} recibo tipo → lo descontado en el recibo, que se deduce igual aunque no esté en el F.572; null si no se sabe
 * @param {number|null} sindical la cuota descontada en el año; null si faltan meses
 * @param {boolean} final si es la liquidación anual o la final: ahí se admite lo que en el mes no
 */
function deduccionesDeclaradas(x, { anio, mes, baseAntes, tomado, recibo, sindical, final }) {
  const t = deduccionesDeTabla(anio, mes), topes = GANANCIAS_POR_ANIO[anio];
  const m = ultimoMes(mes), parte = m / 12;
  const faltas = [], fueraDeNorma = [];
  const conocidos = new Set(GRUPOS.flatMap(g => g.tipos));
  for (const d of x.deductions) if (!conocidos.has(d.type) && d.total) faltas.push(`declaró una deducción de tipo ${d.type}, que el control no conoce`);
  const declarado = (tipo) => {
    const v = accumulatedToMonth(x, tipo, m);
    if (v !== null) return v;
    const suyas = x.deductions.filter(d => d.type === tipo);
    if (SIN_MES.has(tipo) && suyas.every(d => d.total !== null)) return suyas.reduce((a, d) => a + d.total, 0);
    faltas.push(`${RUBROS_SIRADIG[tipo]?.nombre || `tipo ${tipo}`}: el F.572 no trae el detalle por mes`);
    return 0;
  };
  const deducible = (tipo) => {
    if (NO_DEDUCIBLES.has(tipo)) return 0;
    if (tipo === '99') {
      const suyas = x.deductions.filter(d => d.type === '99' && (!d.reason || MOTIVOS_99.has(String(d.reason))));
      if (suyas.some(d => !d.byMonth || !d.reason)) faltas.push('otras deducciones: el F.572 no trae el mes o el motivo');
      return suyas.filter(d => d.byMonth && d.reason)
        .reduce((a, d) => a + Object.entries(d.byMonth).reduce((b, [k, v]) => (Number(k) <= m ? b + v : b), 0), 0);
    }
    const v = declarado(tipo) + (recibo[tipo] || 0);
    const tope = { 2: topes.topeSeguros * parte, 23: topes.topeSeguros * parte, 24: topes.topeSeguros * parte, 4: topes.topeHipotecario,
      5: topes.topeSepelio, 8: t.minimo, 22: t.minimo, 32: t.minimo * 0.4 }[tipo];
    return tope === undefined ? v : Math.min(v, tope);
  };
  const corresponde = new Map();
  let suma = 0;
  const poner = (g, v) => {
    const tom = tomado(g);
    // Lo que no se sabe si salió del recibo no se puede llamar de más: se toma lo del sistema y se dice.
    if (g.tipos.some(tipo => recibo[tipo] === null) && (tom || 0) > v + TOL) { faltas.push(`no se sabe cuánto se descontó en el recibo de ${g.nombre.toLowerCase()}`); v = tom; }
    if (g.conSindical && sindical === null && ((tom || 0) > TOL || v > TOL)) { faltas.push('faltan meses anteriores: no se sabe cuánta cuota sindical se descontó en el año'); v = tom || 0; }
    // El tope de sepelio y el de intereses hipotecarios son anuales y hay sistemas que los prorratean por mes: entre uno y otro se toma lo del sistema.
    const topeAnual = { 4: topes.topeHipotecario, 5: topes.topeSepelio }[g.tipos[0]];
    if (topeAnual && tom !== null && tom < v && tom >= Math.min(v, topeAnual * parte) - TOL) v = tom;
    if (g.soloAnual && !final && v > TOL) {
      if (!tom) v = 0;                    // la norma la deja para la anual, y el sistema hizo eso
      else fueraDeNorma.push(`${g.nombre.toLowerCase()} ${pesos(tom)}`);
    }
    corresponde.set(g, centavos(v));
    return v;
  };
  for (const g of GRUPOS) if (!AL_CINCO.has(g.tipos[0])) suma += poner(g, g.tipos.reduce((a, tipo) => a + deducible(tipo), 0) + (g.conSindical ? sindical || 0 : 0));
  const cinco = Math.max(0, (baseAntes - suma) * 0.05);
  for (const g of GRUPOS) if (AL_CINCO.has(g.tipos[0])) suma += poner(g, Math.min(declarado(g.tipos[0]) + (recibo[g.tipos[0]] || 0), cinco));
  return { corresponde, total: centavos(suma), faltas, fueraDeNorma };
}

// ── El control ───────────────────────────────────────────────────────────────

export function calcularImpuesto(p, period, notasBase = [], mapping = {}) {
  const anio = Number(period.slice(0, 4));
  const base = { controlId: 'm4p_ganancias_impuesto', period, parametrosCliente: [] };
  if (!GANANCIAS_POR_ANIO[anio]) return { ...base, filas: [], error: `Sin controlar: la app no tiene cargadas las tablas de ARCA de ${anio}.` };
  // A mes vencido, el pago de diciembre es de enero para Ganancias: cuenta en lo acumulado de este año.
  const delArchivo = p.tablas.ganancias_tig.filter(r => (String(r.FEC_PAGO).startsWith(`${anio}-`) || delMesFiscal(r).startsWith(`${anio}-`)) && String(r.FEC_PAGO).slice(0, 7) <= period);
  const modo = elegirModo(delArchivo, anio), sinSindical = modo === 'sin_corrida_ni_sindical';
  // La cuota sindical del mes se suma acá una vez, y de acá en más esas filas son como las demás.
  const conSindical = sinSindical ? delArchivo.map(r => ({ ...r, IG_O_DEDUC_REM: (r.IG_O_DEDUC_REM ?? null) === null ? null : r.IG_O_DEDUC_REM + (r.TOT_OTRAS_DED || 0) })) : delArchivo;
  const enModo = sinSindical ? 'sin_corrida' : modo, incluyeCorrida = acumuladoIncluyeCorrida(conSindical);
  const tig = conElOtroEmpleador(conSindical, incluyeCorrida);
  const propias = new Set((p.tablas.ganancias_grupo || []).map(r => onlyDigits(r.CUIT)));

  // Una persona es su CUIL: en una cesión entre empresas del cliente cambia de legajo y el impuesto es uno solo.
  const personas = new Map();
  for (const r of tig) {
    const legajo = p.keyFn(r.legajo), cuil = onlyDigits(r.CUIL), k = cuil || `legajo ${legajo}`;
    if (!personas.has(k)) personas.set(k, { cuil, filas: [] });
    personas.get(k).filas.push(r);
  }
  const liquidado = porPersonaLiquidado(p, period), mesesConPagos = new Set(tig.map(r => String(r.FEC_PAGO).slice(0, 7)));
  const delPago = new Map();             // pago → cuántos lo cobraron y a cuántos se les retuvo o devolvió
  for (const r of tig) {
    const d = delPago.get(r.FEC_PAGO) || { n: 0, conImpuesto: 0, fechas: new Map() };
    d.fechas.set(r.CUENTA, (d.fechas.get(r.CUENTA) || 0) + 1);
    delPago.set(r.FEC_PAGO, { ...d, FEC_PAGO: r.FEC_PAGO, n: d.n + 1, conImpuesto: d.conImpuesto + (difiere(r.IMPUESTO || 0) ? 1 : 0) });
  }
  // La fecha para Ganancias de un pago es la de la mayoría: una final trae la suya.
  for (const d of delPago.values()) d.CUENTA = [...d.fechas].filter(([f]) => f).sort(([, a], [, b]) => b - a)[0]?.[0];
  const nadieRetuvo = (pago) => delPago.get(pago).n > 2 && !delPago.get(pago).conImpuesto;
  /**
   * Un cliente que paga dos veces por mes puede hacer la cuenta en los dos pagos y retener en uno solo. El otro se reconoce porque en
   * todos los meses anteriores del año el pago de esa altura del mes tampoco retuvo, y en el mes hubo antes uno que sí. Diciembre
   * del año anterior sólo se mira en enero: ahí se cierra el año y puede retener cualquiera de los dos. Una devolución suelta no lo
   * cambia: a ése se lo controla con el pago que se la hizo.
   */
  const deTodos = [...delPago.keys()].filter(pago => delPago.get(pago).n > 2), dia = (pago) => String(pago).slice(8, 10), mes7 = (pago) => String(pago).slice(0, 7);
  const casiNadie = (pago) => delPago.get(pago).conImpuesto / delPago.get(pago).n <= CASI_NADIE;
  /** El pago de otro mes que ocupa el mismo lugar. Con la misma cantidad de pagos, el del mismo orden; si no, el más cercano, siempre que sea mutuo. */
  const delMes = (m) => deTodos.filter(o => mes7(o) === m).sort(), lejos = (a, b) => Math.abs(dia(a) - dia(b));
  const masCercano = (pago, m) => delMes(m).sort((a, b) => lejos(a, pago) - lejos(b, pago))[0];
  const delAltura = (pago, m) => {
    const suyos = delMes(mes7(pago)), otros = delMes(m);
    const o = suyos.length === otros.length ? otros[suyos.indexOf(pago)] : masCercano(pago, m);
    return o && lejos(o, pago) <= DIAS_DE_CORRIMIENTO && (suyos.length === otros.length || masCercano(o, mes7(pago)) === pago) ? o : null;
  };
  const soloCuenta = new Set(deTodos.filter(pago => {
    const meses = [...new Set(deTodos.map(mes7))].filter(m => m < mes7(pago)), delAnio = meses.filter(m => m.startsWith(`${anio}-`));
    const anteriores = (delAnio.length ? delAnio : meses).map(m => delAltura(pago, m));
    return casiNadie(pago) && anteriores.length && anteriores.every(o => o && casiNadie(o)) && deTodos.some(o => mes7(o) === mes7(pago) && enOrdenDeCuenta(delPago.get(o), delPago.get(pago)) < 0 && !casiNadie(o));
  }));

  const archivos = mapping.archivos?.siradig || [];
  const zip = archivos.length ? presentacionesDelZip(archivos, anio) : null;
  const hayZip = !!zip?.leidos, importadas = presentacionesImportadas(p, anio);

  // El mínimo no imponible del año entero: lo dedujo quien tuvo un pago de diciembre para Ganancias.
  const minimoDelAnio = Math.max(0, ...tig.filter(f => String(f.FECHA_PAGO_IG_ST || '').startsWith(`${anio}-12`)).map(f => f.IG_G_NO_IMP || 0));

  const filas = [], cuentas = new Map();  // legajo → la cuenta que dio igual, para poder comprobarla en la pantalla
  const cuenta = { evaluados: 0, enElQueRetiene: [], sinRetener: [], quedaRetener: 0, quedaDevolver: 0, sinCalculo: [], noControladas: [], sinCorrida: [], delProximo: [], anualRetener: [], anualDevolver: [], sinF572: [], sinRetOtros: [], sinAnteriores: [], percepciones: [], mesVencido: false, otroAgente: 0, comparados: 0 };
  for (const { cuil, filas: suyas } of personas.values()) {
    suyas.sort(enOrdenDeCuenta);
    const delPeriodo = suyas.filter(r => String(r.FEC_PAGO).slice(0, 7) === period);
    // A mes vencido, en diciembre puede haber un pago de este año (el aguinaldo) y otro que ya es del que viene: se controla el de este.
    const delProximo = delPeriodo.filter(f => String(f.FECHA_PAGO_IG_ST || '').slice(0, 4) > String(anio)), deEsteAnio = delPeriodo.filter(f => !delProximo.includes(f));
    const seFue = delPeriodo.some(f => f.FECHA_BAJA && !(f.FEC_ALTA_EMPLEADO && f.FECHA_BAJA < f.FEC_ALTA_EMPLEADO)), haceCuenta = (f) => controlable(f) && (faltantes(f).length || calculo(f));
    // La final de una baja cierra todo, aunque ya sea del año que viene: el aguinaldo de antes no es su último pago.
    const hayDeEste = deEsteAnio.some(haceCuenta) && !(seFue && delProximo.length), todasDelMes = hayDeEste ? deEsteAnio : delPeriodo;
    // Se controla el pago que retiene. Si sólo cobró en el otro, se rehace la cuenta y no se le pide una retención. A una baja le tienen
    // que devolver lo que sobra en su último pago, sea cual sea.
    const delOtro = (f) => !seFue && soloCuenta.has(f.FEC_PAGO) && (f.IMPUESTO ?? null) !== null && !difiere(f.IMPUESTO);
    const hacenCuenta = todasDelMes.filter(haceCuenta), enElOtro = hacenCuenta.filter(delOtro);
    const noRetiene = enElOtro.length > 0 && enElOtro.length === hacenCuenta.length;
    const delMes = todasDelMes.filter(f => controlable(f) && (noRetiene || !enElOtro.includes(f)));
    if (enElOtro.length) (noRetiene ? cuenta.sinRetener : cuenta.enElQueRetiene).push(p.keyFn(todasDelMes[0].legajo));
    const aparte = todasDelMes.find(r => !controlable(r) && ((r.IMPUESTO ?? null) === null || difiere(r.IMPUESTO)));
    if (aparte) cuenta.noControladas.push(p.keyFn(aparte.legajo));
    const conCalculo = delMes.filter(r => faltantes(r).length || calculo(r));
    // Lo gravado que se cobró en un pago sin la cuenta de Ganancias. Si no tuvo ninguna en el mes, se mira más abajo que no le correspondiera.
    const gravado = (f) => difiere(f.TOT_CON_IMP || 0) || difiere(f.GRAVADO_RECIBO || 0), sinCuenta = delPeriodo.filter(f => gravado(f) && !delPeriodo.some(c => haceCuenta(c) && c.FEC_PAGO === f.FEC_PAGO));
    if (!aparte && todasDelMes.length && (!delMes.length || (sinCuenta.length && (conCalculo.length || sinCuenta.some(f => !controlable(f)))))) cuenta.sinCorrida.push(p.keyFn(todasDelMes[0].legajo));
    if (!delMes.length) continue;
    const r = conCalculo.at(-1) || delMes.at(-1), legajo = p.keyFn(r.legajo);
    const poner = (extra) => filas.push({ legajo, paso: '', corresponde: null, sistema: null, dif: null, efecto: null, caso: '', obs: '', alerta: true, ...extra });
    const sinComparar = (motivo, extra = {}) => poner({ paso: 'Sin comparar', caso: 'falta un dato', sinComparar: true, obs: `Sin comparar: ${motivo}.`, ...extra });
    const duda = delMes.find(f => f.DUDA)?.DUDA;
    if (duda) { cuenta.evaluados++; sinComparar(duda); continue; }
    const mesF = mesFiscal(r);
    // El pago que ya es del año que viene arranca de cero: si dedujo lo del año anterior entero, el impuesto sale de menos. Una final sí deduce el año.
    const arrastra = seFue ? [] : delProximo.filter(f => controlable(f) && Number(String(f.FECHA_PAGO_IG_ST).slice(0, 4)) === Number(anio) + 1 && (f.IG_G_NO_IMP || 0) > 2 * minimoDelAnio * mesFiscal(f) / 12);
    if (minimoDelAnio && arrastra.length) {
      const f = arrastra.at(-1);
      poner({ paso: 'Mínimo no imponible', sistema: centavos(f.IG_G_NO_IMP), caso: 'dedujo el mínimo del año anterior', obs: `Para Ganancias el pago es de ${String(mesFiscal(f)).padStart(2, '0')}/${Number(anio) + 1}, y dedujo ${pesos(f.IG_G_NO_IMP)} de mínimo no imponible: es lo de ${Math.round(f.IG_G_NO_IMP / minimoDelAnio * 12)} meses de ${anio}, y le corresponde lo de ${mesFiscal(f)}. Se le retuvo ${pesos(f.IMPUESTO || 0)}. El resto no se comparó: va con las tablas de ${Number(anio) + 1}.` });
      if (!hayDeEste) { cuenta.evaluados++; continue; }
    }
    if (hayDeEste && delProximo.length) cuenta.delProximo.push(legajo);
    // Si el último pago de este año no le retuvo ni le devolvió a casi nadie, lo que falta queda para la liquidación anual: se mira la cuenta
    // y se dice. A quien sí le retuvieron en el mes se lo controla como siempre.
    const paraLaAnual = hayDeEste && delProximo.length > 0 && !seFue && delPago.get(r.FEC_PAGO).n > 2 && casiNadie(r.FEC_PAGO) && !deEsteAnio.some(f => difiere(f.IMPUESTO || 0));
    if (mesF && String(r.FECHA_PAGO_IG_ST).slice(0, 4) !== String(anio)) { cuenta.evaluados++; sinComparar(`para Ganancias el pago es de ${String(r.FECHA_PAGO_IG_ST).slice(0, 4)}: va con las tablas de ese año`); continue; }
    if (mesF && mesF !== mesDe(r.FEC_PAGO)) cuenta.mesVencido = true;
    const x = hayZip && cuil ? zip.porCuil.get(cuil) : null, importada = [cuil, ...suyas.map(f => `legajo ${p.keyFn(f.legajo)}`)].map(k => importadas.get(k) || '').sort().at(-1);
    const { motivo: esOtro, aclara } = cualF572(x, importada, [r.FEC_PAGO, r.EMITIDO].filter(Boolean).map(f => String(f).slice(0, 10)).sort()[0]);

    if (x?.section === 'B' && !esOtro) {
      // Lo retiene otro empleador: acá no corresponde retener, y no hay cuenta que rehacer.
      cuenta.evaluados++; cuenta.otroAgente++;
      const suma = delMes.reduce((a, f) => ((f.IMPUESTO ?? null) === null || a === null ? null : a + f.IMPUESTO), 0);
      if (suma === null) sinComparar('eligió a otro empleador como agente de retención, y no se sabe si acá se le retuvo');
      else if (difiere(suma)) poner({ paso: 'Retención del mes', corresponde: 0, sistema: centavos(suma), dif: centavos(suma), efecto: centavos(suma), caso: 'eligió otro agente de retención', obs: `En el F.572 eligió a otro empleador como agente de retención, y acá se le ${suma > 0 ? 'retuvo' : 'devolvió'}.${aclara}` });
      else cuentas.set(legajo, { corresponde: 0, sistema: 0, dif: 0, dice: 'Le retiene otro empleador, y acá no se le retuvo' });
      continue;
    }
    if (!conCalculo.length) {
      // Todo en cero: o no llega al mínimo, o el sistema no lo calculó. Sin la cuenta del sistema no se sabe qué deducciones tenía.
      const c = mesF && conLoTomado(r, tablaDelMes(r, anio), anio, enModo);
      if (!c) { cuenta.evaluados++; sinComparar('cobró, no tuvo cálculo de Ganancias y no se puede saber si le correspondía'); }
      else if (c.sujeta > TOL || x?.otherJobs.length) {
        cuenta.evaluados++;
        sinComparar(c.sujeta > TOL ? `el sistema no le hizo la cuenta de Ganancias, y con un bruto acumulado de ${pesos(r.IG_TOT_C_IM_ST)} le correspondería impuesto si no tiene deducciones` : 'el sistema no le hizo la cuenta de Ganancias, y declaró otro empleo', { caso: 'no se calculó Ganancias' });
      } else cuenta.sinCalculo.push(legajo);
      continue;
    }
    cuenta.evaluados++;

    const legajos = [...new Set(hacenCuenta.map(x => p.keyFn(x.legajo)))];
    if (legajos.length > 1) {
      for (const l of legajos) sinComparar(`la misma persona tiene cálculo de Ganancias en dos legajos este mes (${legajos.join(' y ')})`, { legajo: l, caso: 'dos legajos con un mismo CUIL' });
      continue;
    }
    const faltan = [...new Set(conCalculo.flatMap(faltantes))];
    if (faltan.length) { sinComparar(`en lo que tomó Ganancias falta ${lista(faltan.map(c => NECESARIAS[c]))}`); continue; }
    if (!mesF) { sinComparar('no se sabe a qué mes de Ganancias corresponde el pago'); continue; }

    // Qué tabla usar: la del mes o, en una baja, la anual. Si en la baja el sistema usó la del mes, se sigue con ésa y se dice.
    const mesBaja = r.FECHA_BAJA && !(r.FEC_ALTA_EMPLEADO && r.FECHA_BAJA < r.FEC_ALTA_EMPLEADO) ? String(r.FECHA_BAJA).slice(0, 7) : null;
    const baja = [period, `${anio}-${String(mesF).padStart(2, '0')}`].includes(mesBaja);
    const bajaVieja = !!mesBaja && !baja && mesBaja >= `${anio}-01` && mesBaja < period;
    // Sin impuesto, el sistema puede haber recortado la deducción especial: ahí se marca sólo si es justo la de otro mes.
    const usoMinimo = (m) => usoMinimoDe(r, anio, m);
    const usoEspecial = (m) => (r.IG_DED_ESP ?? null) === null || !difiere(r.IG_DED_ESP - deduccionesDeTabla(anio, m).dedEspecial)
      || (!(r.BASE_IMPUESTO > 0) && TABLAS.every(k => difiere(r.IG_DED_ESP - deduccionesDeTabla(anio, k).dedEspecial)));
    const usoTabla = (m) => usoMinimo(m) && usoEspecial(m);
    const delMesF = tablaDelMes(r, anio), delAnio = antesDeJulio(r) && !usoTabla(ANUAL) ? FINAL_PRIMER_SEMESTRE : ANUAL;
    let mes = usoTabla(delAnio) && (baja || bajaVieja || mesF === 12) ? delAnio : delMesF;
    const finalConTablaDelMes = baja && !esAnual(mes) && usoTabla(delMesF);
    if (baja && !finalConTablaDelMes) mes = delAnio;
    const final = baja || esAnual(mes);

    const ba = brutoYAportes(r, enModo);
    if (!ba) { sinComparar('faltan los aportes del mes'); continue; }
    const cargas = cargasDe(r);
    const sis = conLoTomado(r, mes, anio, enModo);
    const faltas = [];                    // lo que impide decir que está bien; se juntan todas antes de dar por comparada a la persona

    // Lo retenido antes, y el tope del 35 %. En la anual y en la final no hay tope. Es sobre lo que se cobra en cada pago (RG 4003,
    // art. 7): con dos liquidaciones en el mes, la última puede retener hasta el 35 % de la suya, además de lo que retuvo la primera.
    const retenido = conCalculo.reduce((a, x) => a + x.IMPUESTO, 0);
    // Lo del mes sale de la última liquidación, que es la que se controla: una anterior puede haberse calculado sin el mes previo.
    const antes = conCalculo[0].RETENIDO_ANTES ?? r.ACM_IMPUESTO - (incluyeCorrida ? retenido : retenido - r.IMPUESTO);
    const porPago = conCalculo.every(x => (x.BRUTO_TOPE ?? null) !== null), previas = porPago ? conCalculo.slice(0, -1) : [];
    const topeDe = (v) => centavos(Math.max(0, v) * TOPE_RETENCION);
    // Sin la clave, el sistema no lo informa y sale de lo liquidado; en null, no se sabe y no se completa.
    const cobrado = porPago ? r.BRUTO_TOPE : conCalculo.some(x => x.BRUTO_TOPE === null) ? null : liquidado.get(cuil || `legajo ${legajo}`) ?? null;
    const retenidoPrevio = previas.reduce((a, x) => a + x.IMPUESTO, 0), dePago = previas.length ? 'en la última liquidación del mes' : 'en el mes';
    const tope = final || cobrado === null ? null : centavos(retenidoPrevio + topeDe(cobrado));
    const previaPasada = final ? null : previas.find(x => x.IMPUESTO > topeDe(x.BRUTO_TOPE) + TOL);
    // El sistema puede calcular su tope sobre una base más chica (sin el aguinaldo o el reintegro por trabajo en casa). Vale sólo si lo
    // que retuvo es justo ese tope: retuvo de menos ahora y lo recupera después.
    const topePropio = !final && (r.BASE_TOPE_SISTEMA ?? null) !== null && retenido > TOL && !difiere(r.IMPUESTO - topeDe(r.BASE_TOPE_SISTEMA));
    // En la anual, en la final o en el pago de diciembre se descuentan las percepciones que declaró en el F.572, hasta el impuesto determinado.
    // Unos sistemas ya las traen en lo retenido antes; en los otros se restan acá, y sólo si con ellas la retención del sistema sale justa de su propio impuesto:
    // si no, sigue marcada y se dice cuánto declaró.
    const delF572 = conCalculo[0].RETENIDO_ANTES === undefined ? p.percepcionesDeclaradas?.(legajo, anio) ?? null : null, declaradas = final || mesF === 12 ? delF572 || 0 : 0;
    const aCuenta = (determinado) => Math.max(0, Math.min(declaradas, determinado)), sinRetencionDe = (v) => r.IMPUESTO_TOTAL - antes - v - retenido;
    const conPercepciones = declaradas > TOL && difiere(sinRetencionDe(0)) && !difiere(sinRetencionDe(aCuenta(r.IMPUESTO_TOTAL)));
    if (conPercepciones) cuenta.percepciones.push(`${legajo}, ${pesos(aCuenta(r.IMPUESTO_TOTAL))}${difiere(declaradas - aCuenta(r.IMPUESTO_TOTAL)) ? ` de ${pesos(declaradas)}` : ''}`);
    const retencion = (c, ya = antes) => { const v = c.determinado - (conPercepciones ? aCuenta(c.determinado) : 0) - ya; return centavos(tope !== null && v > tope ? tope : v); };
    const topeDesconocido = !final && cobrado === null && (retencion(sis) > TOL || retenido > TOL);
    if (topeDesconocido) faltas.push('no se sabe cuánto cobró en el mes, y sin eso no se puede mirar el tope del 35 %');
    if (paraLaAnual && difiere(retencion(sis) - retenido)) { cuenta.ultimoPago = r.FEC_PAGO; (retencion(sis) > retenido ? cuenta.anualRetener : cuenta.anualDevolver).push(legajo); }
    if (noRetiene && difiere(retencion(sis) - retenido)) faltas.push(`sólo tiene la cuenta en el pago del ${dia(r.FEC_PAGO)}/${period.slice(5)}, en el que el sistema no retiene, y según esa cuenta le correspondía ${retencion(sis) > 0 ? 'una retención' : 'una devolución'} de ${pesos(Math.abs(retencion(sis)))}`);
    /** El primer paso donde la cuenta se separa de la del sistema, o null. `ya`: lo que tenía que figurar como retenido antes. */
    const seSepara = (c, ya = antes) => {
      const pasos = [['Ganancia sujeta a impuesto', c.sujeta, Math.max(0, r.BASE_IMPUESTO)], ['Impuesto determinado', c.determinado, r.IMPUESTO_TOTAL], ['Retención del mes', retencion(c, ya), retenido]];
      // Sin saber el tope, retener de menos puede estar bien.
      const i = pasos.findIndex(([, a, b], n) => difiere(a - b) && !(n === 2 && (noRetiene || paraLaAnual || ((topeDesconocido || topePropio) && b < a))));
      if (i < 0) return null;
      const [paso, corresponde, sistema] = pasos[i];
      return { i, paso, corresponde: centavos(corresponde), sistema: centavos(sistema), dif: centavos(sistema - corresponde), efecto: !final && cobrado === null ? null : centavos(retenido - retencion(c, ya)) };
    };

    // 1. La cuenta con lo que tomó el sistema.
    let propia = seSepara(sis);
    const cierraJusto = !difiere(retenido - retencion(sis));
    cuentas.set(legajo, { corresponde: cierraJusto ? retencion(sis) : null, sistema: cierraJusto ? centavos(retenido) : null, dif: cierraJusto ? 0 : null,
      dice: !cierraJusto ? 'La ganancia y el impuesto dan igual, y lo que falta retener o devolver queda para otro pago' : x ? 'La retención da igual con lo que declaró en su F.572' : 'La retención da igual con las deducciones que tomó el sistema',
      cuenta: [['Bruto', null, centavos(ba.bruto)], ['Aportes', null, centavos(ba.aportes)], ['Ganancia sujeta a impuesto', centavos(sis.sujeta), centavos(Math.max(0, r.BASE_IMPUESTO))],
        ['Impuesto determinado', centavos(sis.determinado), centavos(r.IMPUESTO_TOTAL)], ['Ya retenido en el año', null, centavos(antes)], ['Retención del mes', retencion(sis), centavos(retenido)]] });
    const queTabla = () => {
      const t = deduccionesDeTabla(anio, mes), de = (v, k) => TABLAS.find(m => !difiere(v - deduccionesDeTabla(anio, m)[k]));
      const parte = (nombre, v, k) => { const m = de(v, k); return `${nombre} de ${pesos(v)}, ${m ? `que corresponde a ${nombreTabla(m)}` : 'que no corresponde a ningún mes'}. En ${nombreTabla(mes)} es ${pesos(t[k])}`; };
      const mal = [...(usoMinimo(mes) ? [] : [parte('un mínimo no imponible', r.IG_G_NO_IMP, 'minimo')]), ...(usoEspecial(mes) ? [] : [parte('una deducción especial', r.IG_DED_ESP, 'dedEspecial')])];
      return `Tomó ${mal.join('. Y tomó ')}.${TABLAS.some(k => esAnual(k) && usoMinimo(k)) && !baja && !r.FECHA_BAJA && mesF !== 12 ? ' Si es una liquidación final, en los archivos falta su fecha de baja.' : ''}`;
    };
    const sinDato = GRUPOS.filter(g => tomadoDe(r, g) === null).map(g => g.nombre.toLowerCase());
    const aMedias = GRUPOS.filter(g => tomadoDe(r, g) !== null && g.cols.some(c => (r[c] ?? null) === null)).map(g => g.nombre.toLowerCase());
    if ((r.IG_OCARGAS_REM ?? null) === null) aMedias.push('hijos incapacitados');
    if ((r.IG_CONYUGE_REM ?? null) === null) sinDato.push('cónyuge');
    if ((r.IG_HIJOS_REM ?? null) === null) sinDato.push('hijos');
    // Una deducción que falta sólo puede explicar que el sistema tenga menos ganancia sujeta que la cuenta, nunca más.
    if (propia?.i === 0 && propia.dif < 0 && (sinDato.length || aMedias.length) && usoTabla(mes)) {
      faltas.push(`la cuenta no llega a la ganancia sujeta del sistema, y no se sabe cuánto tomó de ${lista([...sinDato, ...aMedias])}`);
      propia = null;
    } else if (!(sis.sujeta > 0) && sinDato.length) faltas.push(`no se sabe cuánto tomó el sistema de ${lista(sinDato)}`);   // con impuesto, que la suma cierre prueba que no tomó nada
    // Meta4 guarda aparte lo que descontó de percepciones. Si no es lo declarado, o no se sabe qué declaró, hay que mirarlo.
    const tomoPercepciones = conCalculo[0].RETENIDO_ANTES === undefined ? r.PAGOS_A_CUENTA || 0 : 0;
    const dePercepciones = () => (conPercepciones || !(declaradas > TOL || difiere(tomoPercepciones)) ? '' : ` ${declaradas > TOL ? `En el F.572 declaró percepciones por ${pesos(declaradas)}, y con ellas la cuenta tampoco cierra` : delF572 ? 'Las percepciones del F.572 entran recién en el pago de diciembre, en la anual o en la final' : delF572 === 0 ? 'En lo importado del F.572 no figuran percepciones' : 'No se sabe si declaró percepciones en el F.572'}${difiere(tomoPercepciones) ? `: el sistema descontó ${pesos(tomoPercepciones)}` : ''}.`);
    // Con Ganancias forzada, lo retenido es lo del recibo y `CALCULADO` lo que había dado la cuenta del sistema.
    const forzada = conCalculo.some(x => (x.CALCULADO ?? null) !== null), sinForzar = conCalculo.reduce((a, x) => a + (x.CALCULADO ?? x.IMPUESTO), 0);
    const porQuePropia = () => {
      if (propia.i === 2) {
        if (tope !== null && retenido > tope + TOL) return ['retuvo más del 35 %', `Se retuvo ${pesos(retenido - retenidoPrevio)} y el tope es ${pesos(topeDe(cobrado))}, el 35 % de ${pesos(cobrado)} que cobró ${dePago}.`];
        // Lo que calculó el sistema está bien y se liquidó otro importe, cargado a mano.
        if (forzada && !difiere(sinForzar - retencion(sis))) return ['Ganancias forzada', `La retención se cargó a mano (609996): se retuvo ${pesos(retenido)}. El sistema había calculado ${pesos(sinForzar)}, y esa cuenta da bien.`];
        if (retencion(sis) < 0 && !difiere(retenido)) return ['no se devolvió lo retenido de más', `En el año ya se retuvieron ${pesos(antes)} y el impuesto determinado es ${pesos(sis.determinado)}: corresponde devolver ${pesos(-retencion(sis))} y no se devolvió. ${nadieRetuvo(r.FEC_PAGO) ? 'En ese pago no se le retuvo ni se le devolvió a nadie: si es uno especial, puede faltar la liquidación del mes.' : 'Fijate si el sistema está configurado para no devolver.'}${dePercepciones()}`];
        return ['la retención no sale de la cuenta', `El impuesto determinado es ${pesos(sis.determinado)} y ya se habían retenido ${pesos(antes)}: corresponde ${pesos(retencion(sis))} y se retuvo ${pesos(retenido)}.${dePercepciones()}`];
      }
      if (propia.i === 1) return ['la escala no da', `Con una ganancia sujeta de ${pesos(sis.sujeta)}, la escala de ${nombreTabla(mes)} da ${pesos(sis.determinado)}.`];
      if (!usoTabla(mes)) return ['usó otra tabla de deducciones', queTabla()];
      return ['la suma no da', `Con el bruto, los aportes y las deducciones que tomó el sistema, y las deducciones personales de ${nombreTabla(mes)}, no se llega a su ganancia sujeta a impuesto.`];
    };
    // Lo retenido antes, contra lo que retuvieron los pagos anteriores. Si el sistema cuenta menos, vuelve a retener lo que ya retuvo:
    // ése es el error, y si la retención tampoco da, es por eso.
    const informado = conCalculo[0].RETENIDO_ANTES !== undefined, acumAntes = (f) => f.RETENIDO_ANTES ?? f.ACM_IMPUESTO - (incluyeCorrida ? f.IMPUESTO : 0);
    const contaba = acumAntes(r);
    const previo = retenidoAfuera({ suyas, r, contaba, anio, period, acumAntes, mesesConPagos });
    // Cuando el sistema informa lo retenido antes, alcanza con el mes anterior: cada mes se mira contra el que lo precede.
    if (informado ? previo.afuera === null : !previo.completo) cuenta.sinAnteriores.push(legajo);
    let afuera = previo.afuera;
    // Si la final salteó el pago anterior entero, tampoco contó sus haberes: devolver sólo lo retenido sería otro error. Vale si la
    // retención sale de la cuenta que hizo; si no, el problema es otro. Donde el sistema informa lo retenido antes puede ser un archivo viejo.
    const salteado = !final || informado || afuera === null || difiere(r.IMPUESTO_TOTAL - contaba - r.IMPUESTO) ? null : pagoSalteado(suyas, r, anio, enModo, afuera);
    // El que se fue y volvió a entrar, si el sistema hizo la cuenta de cero: no contó lo retenido antes de la baja, y tampoco lo que cobró.
    // Cuánto impuesto falta o sobra depende de todo el año junto, y no sale de lo retenido solo: se dice qué pasó, sin importe.
    // El acumulado no pasa de lo que cobró desde que volvió, y no trae nada como de otro empleador. Si contó una parte de lo anterior, no es esto.
    const sinLoAnterior = r.IG_TOT_C_IM_ST < previo.cobradoDespues + TOL && !difiere(r.BASE_ANT_EMP || 0) && !difiere(r.REM_ANT_EMP || 0);
    if (!salteado && !informado && afuera !== null && previo.antesDeLaBaja > TOL && !difiere(afuera + previo.antesDeLaBaja) && sinLoAnterior) {
      const alta = String(r.FEC_ALTA_EMPLEADO).slice(0, 10).split('-').reverse().join('/');
      poner({ paso: 'Retención del mes', caso: 'volvió a entrar y la cuenta arrancó de cero',
        obs: `Volvió a entrar el ${alta} y el sistema hizo la cuenta como si fuera nuevo: no contó lo que cobró en el año antes de la baja, ni ${previo.empatan ? 'lo que' : `los ${pesos(previo.antesDeLaBaja)} que`} se le ${previo.empatan ? 'había' : 'habían'} retenido. En el mes se ${retenido < 0 ? 'devolvió' : 'retuvo'} ${pesos(Math.abs(retenido))}. Fijate si falta cargar lo del período anterior como de otro empleador.` });
      afuera = null;                      // ya está dicho
      if (propia) { const [caso, obs] = porQuePropia(); poner({ ...propia, caso, obs }); }
    } else if (salteado) {
      const conPago = conLoTomado({ ...r, IG_TOT_C_IM_ST: r.IG_TOT_C_IM_ST + salteado.TOT_CON_IMP, IG_TOT_JUB_ST: r.IG_TOT_JUB_ST + aportesDelPago(salteado) }, mes, anio, enModo);
      const debia = retencion(conPago, centavos(contaba - afuera - conCalculo.slice(0, -1).reduce((a, f) => a + f.IMPUESTO, 0)));
      const efecto = centavos(retenido - debia), delPago = `${dia(salteado.FEC_PAGO)}/${String(salteado.FEC_PAGO).slice(5, 7)}`;
      if (difiere(efecto)) poner({ paso: 'Retención del mes', corresponde: debia, sistema: centavos(retenido), dif: efecto, efecto, caso: 'no contó el pago anterior',
        obs: `No contó el pago del ${delPago}: ni sus haberes (${pesos(salteado.TOT_CON_IMP)}), ni sus aportes, ni ${salteado.IMPUESTO < 0 ? 'lo que devolvió' : 'lo que retuvo'} (${pesos(Math.abs(salteado.IMPUESTO))}). Contándolo, en el mes correspondía ${debia < 0 ? 'devolver' : 'retener'} ${pesos(Math.abs(debia))} y se ${retenido < 0 ? 'devolvió' : 'retuvo'} ${pesos(Math.abs(retenido))}. Le quedaron retenidos ${pesos(Math.abs(efecto))} de ${efecto < 0 ? 'menos' : 'más'}.` });
      afuera = null;                      // ya está dicho
      if (propia && propia.i !== 2) { const [caso, obs] = porQuePropia(); poner({ ...propia, caso, obs }); }
    } else if (afuera !== null && afuera < -TOL) {
      const deberia = centavos(contaba - afuera), delMesAntes = conCalculo.slice(0, -1).reduce((a, f) => a + f.IMPUESTO, 0);
      const pasoElTope = tope !== null && retenido > tope + TOL ? ` Además pasó el 35 % de lo que cobró: el tope es ${pesos(tope)}.` : '';
      const correspondia = retencion(sis, centavos(deberia - delMesAntes));
      // Si retuvo justo su propio tope, contar bien lo anterior no lo hace retener más.
      const efecto = !final && cobrado === null ? null : topePropio && correspondia > retenido ? 0 : centavos(retenido - correspondia);
      poner({ paso: 'Retención del mes', corresponde: deberia, sistema: centavos(contaba), dif: afuera, efecto, caso: 'no contó todo lo retenido antes',
        obs: `Por lo que retuvieron los pagos anteriores tenía que contar ${pesos(deberia)} como ya retenido, y contó ${pesos(contaba)}.${efecto > TOL ? ' Lo que no contó lo volvió a retener.' : ''}${pasoElTope}${forzada ? ` La retención del mes se cargó a mano (609996): el sistema había calculado ${pesos(sinForzar)}.` : ''}${informado ? ' Si el archivo del mes anterior se bajó antes del último recálculo, bajalo de nuevo.' : ''}` });
      afuera = null;                      // ya está dicho
      if (propia && propia.i !== 2) { const [caso, obs] = porQuePropia(); poner({ ...propia, caso, obs }); }
    } else if (propia) { const [caso, obs] = porQuePropia(); poner({ ...propia, caso, obs }); }
    // La cuenta del pago que no retiene también se rehace: lo único que no se le pide es la retención. Con dos imputaciones en ese pago
    // la cuenta queda partida entre las dos y no se puede rehacer.
    // De un pago que para Ganancias es del año que viene no hay tabla, y en diciembre vale la del mes o la del año entero.
    const noCierra = (f, m) => { const c = conLoTomado(f, m, anio, enModo); return c && (difiere(c.sujeta - Math.max(0, f.BASE_IMPUESTO)) || difiere(c.determinado - f.IMPUESTO_TOTAL)) ? { f, c } : null; };
    const deUnaImputacion = enElOtro.filter(f => !faltantes(f).length && delMesFiscal(f).startsWith(`${anio}-`) && todasDelMes.filter(o => o.FEC_PAGO === f.FEC_PAGO).length === 1);
    const otra = propia || noRetiene ? null : deUnaImputacion.map(f => (mesFiscal(f) === 12 && !noCierra(f, ANUAL) ? null : noCierra(f, tablaDelMes(f, anio)))).find(Boolean);
    for (const f of noRetiene ? [] : deUnaImputacion) { const queda = f.IMPUESTO_TOTAL - f.ACM_IMPUESTO; if (queda > TOL) cuenta.quedaRetener++; else if (queda < -TOL) cuenta.quedaDevolver++; }
    if (otra) {
      const enSujeta = difiere(otra.c.sujeta - Math.max(0, otra.f.BASE_IMPUESTO)), [corresponde, sistema] = enSujeta ? [otra.c.sujeta, otra.f.BASE_IMPUESTO] : [otra.c.determinado, otra.f.IMPUESTO_TOTAL];
      poner({ paso: enSujeta ? 'Ganancia sujeta a impuesto' : 'Impuesto determinado', corresponde: centavos(corresponde), sistema: centavos(sistema), dif: centavos(sistema - corresponde), efecto: 0, caso: 'la cuenta del pago que no retiene no da',
        obs: `En el pago del ${dia(otra.f.FEC_PAGO)}/${period.slice(5)} no se llega a lo que guardó el sistema. En ese pago no se retiene, así que este mes no cambia la retención.` });
    }
    const avisarAfuera = (porQue) => { if (afuera !== null && difiere(afuera)) avisar('Retención del mes', 'retenido antes que no sale de los meses anteriores', `De lo retenido en el año, ${pesos(afuera)} no sale de los meses anteriores que traen los archivos. ${porQue}.`); };
    if (previaPasada && (propia?.i !== 2 || forzada)) poner({ paso: 'Retención del mes', corresponde: topeDe(previaPasada.BRUTO_TOPE), sistema: centavos(previaPasada.IMPUESTO), dif: centavos(previaPasada.IMPUESTO - topeDe(previaPasada.BRUTO_TOPE)), caso: 'retuvo más del 35 %', obs: `En una liquidación anterior del mes se retuvo ${pesos(previaPasada.IMPUESTO)} y el tope es ${pesos(topeDe(previaPasada.BRUTO_TOPE))}, el 35 % de ${pesos(previaPasada.BRUTO_TOPE)} que cobró en ella.` });

    const avisar = (paso, caso, obs, extra = {}) => poner({ paso, caso, obs, alerta: false, aviso: true, ...extra });
    if (!propia && !usoTabla(mes)) avisar('Deducciones', 'usó otra tabla, sin efecto en el impuesto del mes', `${queTabla()} Este mes el impuesto da igual.`);
    if (topePropio && !propia && difiere(retencion(sis) - retenido)) avisar('Retención del mes', 'el sistema usó un tope más bajo', `Se retuvo ${pesos(r.IMPUESTO)}, justo el 35 % de ${pesos(r.BASE_TOPE_SISTEMA)}. Contando todo lo que cobró ${dePago} (${pesos(cobrado)}), el aguinaldo y el reintegro por trabajo en casa incluidos, podía retener ${pesos(retencion(sis) - retenidoPrevio)}. Lo que falta se retiene después.`);
    if (bajaVieja && !esAnual(mes) && usoTabla(mes)) avisar('Pago posterior a la baja', 'tablas del mes después de una baja', `Tuvo la baja en ${nombreTabla(Number(mesBaja.slice(5)))} y este pago se calculó con las tablas de ${nombreTabla(mesF)}, no con las del año entero. Confirmá que sea el criterio.`);
    if (finalConTablaDelMes) avisar('Liquidación final', 'tablas del mes en una baja', `Es una liquidación final y el sistema usó las tablas de ${nombreTabla(mesF)}, no las anuales. Confirmá que sea el criterio.`);

    // 2. La cuenta con lo que declaró en el F.572.
    const conF572 = GRUPOS.map(g => [g, tomadoDe(r, g) || 0]).filter(([g, v]) => !g.conSindical && v > TOL);
    if (!x) {
      if (faltas.length) sinComparar(lista(faltas));
      cuenta.sinF572.push(legajo);
      avisarAfuera((r.RET_OTROS_EMP ?? null) === null ? 'Puede ser de otro empleo: con su F.572 se sabe' : `Tampoco es de otro empleo: de ahí el sistema tomó ${pesos(r.RET_OTROS_EMP)}`);
      if (hayZip && (conF572.length || difiere(cargas))) {
        avisar('Deducciones', 'sin su F.572', `Se le tomaron ${lista([...conF572.map(([g, v]) => `${g.nombre.toLowerCase()} ${pesos(v)}`), ...(difiere(cargas) ? [`cargas de familia ${pesos(cargas)}`] : [])])}, y su F.572 no está en el ZIP: no se pudo comprobar.`, { yaContado: true });
      }
      continue;
    }
    if (esOtro) {
      sinComparar(lista([...faltas, esOtro]), { caso: 'el F.572 del ZIP no es el que usó el sistema' });
      avisarAfuera('Puede ser de otro empleo: con el F.572 que usó el sistema se sabe');
      continue;
    }
    const m = ultimoMes(mes);
    const oe = otrosEmpleos(x, m, propias);
    const obs = [];
    const anterior = (r.BASE_ANT_EMP || 0) + (r.REM_ANT_EMP || 0);
    if ((r.BASE_ANT_EMP ?? null) === null && (r.REM_ANT_EMP ?? null) === null) faltas.push(`${oe.n ? 'declaró otro empleo y ' : ''}no se sabe cuánto tomó el sistema de otros empleos`);
    if (oe.otros.size) faltas.push(`declaró en otro empleo importes que el control no calcula (${lista([...oe.otros])})`);
    for (const a of x.adjustments || []) faltas.push(String(a.type) === '2' ? 'declaró el retiro de un aporte a una SGR, y no se sabe si el sistema lo sumó' : `declaró un ajuste de tipo ${a.type}, que el control no calcula`);
    const pagosACuenta = (x.payments || []).filter(d => d.total === null || d.total > TOL).length;
    if (pagosACuenta || difiere(r.PAGOS_A_CUENTA || 0)) faltas.push(`tiene pagos a cuenta (impuesto al cheque, percepciones) y el control no los comprueba: ${pagosACuenta ? 'los declaró' : 'no los declaró'} y el sistema ${(r.PAGOS_A_CUENTA ?? null) === null ? 'no dice cuánto tomó' : `tomó ${pesos(r.PAGOS_A_CUENTA)}`}`);
    const deCargas = expectedDependents(x.dependents, { year: anio, month: m, final: esAnual(mes), primerSemestre: mes > ANUAL });
    if (!deCargas.amounts) faltas.push(...deCargas.missing);
    const cargasF572 = deCargas.amounts || { conyuge: 0, hijo: 0, hijo_incapacitado: 0 };

    const aportesOtros = r.APORTES_OTROS_EMP ?? null;
    if (aportesOtros === null && oe.aportes > TOL) faltas.push(`declaró aportes de otro empleo por ${pesos(oe.aportes)} y no se sabe cuánto tomó el sistema`);
    const aportesF572 = ba.aportes + (aportesOtros === null ? 0 : oe.aportes - aportesOtros);
    const brutoF572 = ba.bruto - anterior + oe.bruto;
    const recibo = { 1: r.RECIBO_1 ?? null, 2: r.RECIBO_2 ?? null, 5: r.RECIBO_5 ?? null };
    const sindical = r.SINDICAL_ACUM ?? (desdeElPrincipio(suyas[0], anio, r) ? suyas.filter(f => mesFiscal(f) <= mesF && enOrdenDeCuenta(f, r) <= 0).reduce((a, f) => (a === null || (f.TOT_OTRAS_DED ?? null) === null ? null : a + f.TOT_OTRAS_DED), 0) : null);
    const ded = deduccionesDeclaradas(x, { anio, mes, final, baseAntes: brutoF572 - aportesF572, tomado: g => tomadoDe(r, g), recibo, sindical: sindical === null ? null : sindical + oe.sindical });
    faltas.push(...ded.faltas);
    const suma = Object.values(cargasF572).reduce((a, v) => a + v, 0);
    const dec = recalcular({ anio, mes, bruto: brutoF572, aportes: aportesF572, generales: ded.total, cargas: suma });

    // Rubro por rubro: lo que correspondía contra lo que se tomó.
    const rubros = [];
    const rubro = (nombre, va, tom) => {
      if (tom === null) { if (va > TOL) faltas.push(`declaró ${nombre.toLowerCase()} por ${pesos(va)} y no se sabe cuánto tomó el sistema`); }
      else if (difiere(tom - va)) rubros.push({ nombre, va: centavos(va), tom: centavos(tom), dif: centavos(tom - va) });
    };
    for (const [g, va] of ded.corresponde) rubro(g.nombre, va, tomadoDe(r, g));
    rubro('Cónyuge', cargasF572.conyuge, r.IG_CONYUGE_REM ?? null);
    rubro('Hijos', cargasF572.hijo + cargasF572.hijo_incapacitado, (r.IG_HIJOS_REM ?? null) === null || ((r.IG_OCARGAS_REM ?? null) === null && cargasF572.hijo_incapacitado > TOL) ? null : r.IG_HIJOS_REM + (r.IG_OCARGAS_REM || 0));
    rubro('Otros empleos', oe.bruto, (r.BASE_ANT_EMP ?? null) === null && (r.REM_ANT_EMP ?? null) === null ? null : anterior);
    if (aportesOtros !== null) rubro('Aportes de otros empleos', oe.aportes, aportesOtros);

    // Lo que retuvo el otro empleador tiene que estar en lo retenido antes, y lo que no declaró no tiene que estar.
    let ya = antes;
    if (oe.n || r.RET_OTROS_EMP) {
      const otros = r.RET_OTROS_EMP ?? previo.afuera;
      if ((r.RET_OTROS_EMP ?? null) === null) afuera = null;     // ya se mira acá, contra lo que declaró
      if (otros === null) faltas.push('declaró otro empleo y, sin los meses anteriores, no se sabe si se tomó lo que le retuvieron ahí');
      else {
        ya = centavos(antes - otros + oe.retenido);
        if (difiere(otros - oe.retenido)) obs.push(`Retención del otro empleo: ${oe.n ? `declaró ${pesos(oe.retenido)}` : 'no declaró ninguna'} y se tomó ${pesos(otros)}`);
      }
    }
    else if ((r.RET_OTROS_EMP ?? null) === null && previo.afuera === null && (informado || previo.completo)) cuenta.sinRetOtros.push(legajo);
    avisarAfuera(oe.n ? 'Declaró otro empleo, y no es lo que el sistema tomó de ahí' : 'No declaró otro empleo');
    // Las faltas se miran recién acá, con todas juntas: la persona con una sola no puede quedar como comparada.
    if (faltas.length) sinComparar(lista([...new Set(faltas)]));
    else cuenta.comparados++;

    if (ded.fueraDeNorma.length) {
      avisar('Deducciones', 'deducción anual tomada en el mes', `Se tomó en el mes ${lista(ded.fueraDeNorma)}. La RG 4003 (Anexo II, ap. D) la admite sólo en la liquidación anual o en la final.`);
    }
    const detalle = rubros.map(z => `${z.nombre}: corresponde ${pesos(z.va)} y se tomó ${pesos(z.tom)}`);
    const separada = seSepara(dec, ya);
    if (separada && (rubros.length || obs.length)) {
      poner({ ...separada, ...(faltas.length ? { efecto: null } : {}), caso: rubros.length === 1 && !obs.length ? `${rubros[0].nombre.toLowerCase()}: distinto del F.572` : rubros.length ? 'deducciones distintas del F.572' : 'retención de otro empleo', obs: `${lista([...detalle, ...obs])}.${aclara}` });
    } else if (obs.length) {
      poner({ paso: 'Retención del mes', caso: 'retención de otro empleo', obs: `${lista([...detalle, ...obs])}.${aclara}` });
    } else if (rubros.length) {
      avisar('Deducciones', 'distinto del F.572, sin efecto en el impuesto del mes', `${lista(detalle)}. Este mes el impuesto da igual.${aclara}`);
    } else if (separada && !propia && !faltas.length) {
      poner({ ...separada, caso: 'no cierra con el F.572', obs: `Los rubros coinciden con el F.572 y la cuenta no da igual: hay una diferencia que no se puede abrir.${aclara}` });
    }
  }

  filas.sort((a, b) => Number(!!b.alerta) - Number(!!a.alerta) || Math.abs(b.efecto || 0) - Math.abs(a.efecto || 0) || porNumero(a.legajo, b.legajo));
  // Lo que no se pudo comparar se muestra y no cuenta como legajo para revisar: deja el control en amarillo (criterio de SIRADIG, 06/12/2026).
  const conAlerta = legajosDeFilas(filas.filter(f => f.alerta && !f.sinComparar));
  const sinComparar = [...new Set(filas.filter(f => f.sinComparar).map(f => f.legajo))];
  const conAviso = [...new Set(filas.filter(f => f.aviso && !f.yaContado).map(f => f.legajo))];
  const conFila = new Set(filas.map(f => f.legajo)), miradas = [...cuentas].filter(([l]) => !conFila.has(l)).map(([legajo, x]) => ({ legajo, ...x }));
  const notas = [...notasBase, `Tablas: ${GANANCIAS_POR_ANIO[anio].fuente}. Se compara a un peso.`,
    'Primero rehace la cuenta con las deducciones que tomó el sistema; después, con las que el empleado declaró en el F.572. La diferencia es lo del sistema menos lo que corresponde, y el efecto es cuánto se retuvo de más o de menos en el mes.'];
  if (modo !== 'normal') notas.push(`En estos archivos, ${enModo === 'sin_corrida' ? `al bruto${sinSindical ? ', a la cuota sindical' : ''} y a los aportes acumulados les falta lo del mes` : 'a los aportes acumulados les falta lo del mes'}, y el control se lo suma: así cierra la mayoría. Si a todos les hubieran tomado mal los aportes${sinSindical ? ' o la cuota sindical' : ''} de la misma manera, no se vería.`);
  const delOtroPago = [...soloCuenta].filter(pago => mes7(pago) === period);
  if (delOtroPago.length) {
    notas.push(`En el pago del ${lista(delOtroPago.map(pago => `${dia(pago)}/${period.slice(5)}`))} el sistema hace la cuenta y no le retiene a nadie, y en ${period.endsWith('-01') ? 'diciembre' : 'los meses anteriores del año'} tampoco. ${plural(cuenta.enElQueRetiene.length, 'legajo se controló', 'legajos se controlaron')} con el pago del mes que sí retiene; del otro se miró la cuenta y no la retención.${cuenta.quedaRetener || cuenta.quedaDevolver ? ` En ese otro pago la cuenta da para retener más a ${plural(cuenta.quedaRetener, 'legajo', 'legajos')} y para devolver a ${plural(cuenta.quedaDevolver, 'legajo', 'legajos')}: el sistema lo deja para el próximo pago que retiene.` : ''}${cuenta.sinRetener.length ? ` A ${plural(cuenta.sinRetener.length, 'legajo que sólo tiene la cuenta en ése', 'legajos que sólo tienen la cuenta en ése')} se le rehízo la cuenta y tampoco se le miró la retención (${lista(cuenta.sinRetener.sort(porNumero), 10)}).` : ''}`);
  }
  const fueraDeLegajo = [];
  if (!archivos.length) fueraDeLegajo.push('falta el ZIP del F.572 (sin él no se comprueban las deducciones, las cargas de familia ni los otros empleos)');
  else if (!hayZip) fueraDeLegajo.push(`no se pudo abrir ningún ZIP del F.572 (${lista(zip.errores)})`);
  else {
    notas.push(`${plural(zip.leidos, 'ZIP leído', 'ZIP leídos')} del F.572, con ${plural(zip.porCuil.size, 'empleado', 'empleados')}: de cada uno vale la presentación de número más alto. ${plural(cuenta.comparados, 'legajo comparado', 'legajos comparados')} contra su F.572.`);
    if (zip.errores.length) fueraDeLegajo.push(`${plural(zip.errores.length, 'archivo del F.572 que no se pudo leer', 'archivos del F.572 que no se pudieron leer')} (${lista(zip.errores, 3)})`);
    if (cuenta.sinF572.length) fueraDeLegajo.push(`${plural(cuenta.sinF572.length, 'legajo sin su F.572 en el ZIP, con las deducciones sin comprobar', 'legajos sin su F.572 en el ZIP, con las deducciones sin comprobar')} (${lista(cuenta.sinF572.sort(porNumero), 10)})`);
  }
  if (sinComparar.length) fueraDeLegajo.push(`${plural(sinComparar.length, 'legajo que no se pudo comparar', 'legajos que no se pudieron comparar')} (${lista(sinComparar, 10)})`);
  if (conAviso.length) fueraDeLegajo.push(`${plural(conAviso.length, 'legajo con un aviso para mirar, que no cuenta como diferencia', 'legajos con un aviso para mirar, que no cuentan como diferencia')} (${lista(conAviso.sort(porNumero), 10)})`);
  if (cuenta.sinRetOtros.length) fueraDeLegajo.push(`${plural(cuenta.sinRetOtros.length, 'legajo que no declaró otro empleo', 'legajos que no declararon otro empleo')}: faltan los meses anteriores para saber si le tomaron una retención de afuera (${lista(cuenta.sinRetOtros.sort(porNumero), 10)})`);
  if (cuenta.sinAnteriores.length) fueraDeLegajo.push(`${plural(cuenta.sinAnteriores.length, 'legajo', 'legajos')} sin los pagos anteriores del año en los archivos: no se sabe si lo que el sistema cuenta como ya retenido está bien (${lista(cuenta.sinAnteriores.sort(porNumero), 10)})`);
  if (cuenta.mesVencido) fueraDeLegajo.push('hay pagos que para Ganancias son del mes siguiente: si el cliente no paga a mes vencido, la tabla está mal');
  if (cuenta.noControladas.length) fueraDeLegajo.push(`${plural(cuenta.noControladas.length, 'legajo con una retención', 'legajos con una retención')} en una corrida de otro mes o sin impuesto, que este control no mira (${lista(cuenta.noControladas.sort(porNumero), 10)})`);
  if (cuenta.delProximo.length) fueraDeLegajo.push(`${plural(cuenta.delProximo.length, 'legajo cobró', 'legajos cobraron')} también un pago que para Ganancias es del año que viene: se controló el de ${anio}, y el otro va con las tablas de ese año (${lista(cuenta.delProximo.sort(porNumero), 10)})`);
  if (cuenta.anualRetener.length || cuenta.anualDevolver.length) fueraDeLegajo.push(`el pago del ${dia(cuenta.ultimoPago)}/${period.slice(5)} es el último de ${anio} para Ganancias y no le retuvo ni le devolvió a casi nadie: según la cuenta de ese pago ${[[cuenta.anualRetener, 'le retuvieron de menos a'], [cuenta.anualDevolver, 'le retuvieron de más a']].filter(([ls]) => ls.length).map(([ls, que]) => `${que} ${plural(ls.length, 'legajo', 'legajos')} (${lista(ls.sort(porNumero), 10)})`).join(', y ')}. Se ajusta en la liquidación anual`);
  if (cuenta.sinCorrida.length) fueraDeLegajo.push(`${plural(cuenta.sinCorrida.length, 'legajo cobró', 'legajos cobraron')} algo en el mes en una corrida de otro mes o sin cálculo de Ganancias, y eso no se controló (${lista(cuenta.sinCorrida.sort(porNumero), 10)})`);
  if (cuenta.percepciones.length) notas.push(`A ${plural(cuenta.percepciones.length, 'legajo se le', 'legajos se les')} descontaron del impuesto las percepciones declaradas en el F.572, y con ellas la retención sale justa. Entran una vez en el año, en el pago de diciembre, en la anual o en la final, y hasta el impuesto determinado: ${lista(cuenta.percepciones.sort(porNumero), 10)}.`);
  if (cuenta.otroAgente) notas.push(`${plural(cuenta.otroAgente, 'legajo eligió', 'legajos eligieron')} a otro empleador como agente de retención.`);
  if (cuenta.sinCalculo.length) notas.push(`${plural(cuenta.sinCalculo.length, 'legajo cobró, no tuvo', 'legajos cobraron, no tuvieron')} cálculo de Ganancias en el mes y por lo acumulado no le corresponde impuesto (${lista(cuenta.sinCalculo.sort(porNumero), 10)}).`);
  return { ...base, filas, miradas, columnasMiradas: ['Paso', 'Corresponde', 'Sistema'], notas, fueraDeLegajo, legajosAlerta: conAlerta,
    fichas: [{ label: 'Comparados con su F.572', value: cuenta.comparados, sub: `de ${plural(cuenta.evaluados, 'legajo', 'legajos')} con cálculo de Ganancias` }],
    conteos: { evaluados: cuenta.evaluados, alertas: conAlerta.length } };
}

/** Lo cobrado en el mes por persona, de lo liquidado: lo que entra a Ganancias, el SAC y el reintegro por trabajo en casa. Vacío si no vino. */
function porPersonaLiquidado(p, period) {
  const cuilDe = new Map(p.tablas.ganancias_tig.map(r => [p.keyFn(r.legajo), onlyDigits(r.CUIL)]));
  const out = new Map(), vistos = new Set();
  for (const f of p.tablas.ganancias_tnm || []) {
    if (String(f.fec_pago).slice(0, 7) !== period || f.tipo !== 'H') continue;
    const casa = /home\s*office|teletrabajo/i.test(f.nombre || '');
    if (!casa && !f.es_sac && f.renglon !== 'TOT_CON_IMP') continue;
    const l = p.keyFn(f.legajo), k = cuilDe.get(l) || `legajo ${l}`;
    // Un reintegro que además va al bruto viene en dos filas: entra una sola vez.
    if (casa) { const u = [k, f.fec_pago, f.fec_imputacion, f.codigo, f.importe].join('|'); if (vistos.has(u)) continue; vistos.add(u); }
    out.set(k, (out.get(k) || 0) + (f.importe || 0));
  }
  return out;
}

/** ¿Están los pagos del año hasta `r`? Si el sistema no lo dice: la primera fila es de enero, para Ganancias, o del mes en que ingresó. */
const desdeElPrincipio = (primera, anio, r) => r.DESDE_EL_PRINCIPIO ?? (delMesFiscal(primera) === `${anio}-01` || String(primera.FEC_ALTA_EMPLEADO || '').slice(0, 7) === String(primera.FEC_PAGO).slice(0, 7));

/** Los aportes de un pago. Si falta uno no se sabe. */
const aportesDelPago = (f) => { const v = [f.TOT_JUBILACION, f.TOT_LEY_19032, f.TOT_OBRA_SOC]; return v.some(x => (x ?? null) === null) ? null : v.reduce((a, x) => a + x, 0); };
/**
 * El pago anterior del mismo año, si la final lo salteó entero: el bruto, los aportes y lo retenido acumulados (`afuera`) salen iguales que si
 * no hubiera existido. Sin eso exacto, o si ese pago trajo SAC, que se reparte en el año y no se sabe cómo le habría tocado, null.
 */
function pagoSalteado(suyas, r, anio, modo, afuera) {
  const [previo, antes] = [null, null, ...suyas.filter(f => f !== r && delMesFiscal(f).startsWith(`${anio}-`) && enOrdenDeCuenta(f, r) <= 0 && controlable(f) && !faltantes(f).length && calculo(f))].slice(-2);
  if (!antes || antes.FEC_PAGO >= r.FEC_PAGO || !difiere(antes.TOT_CON_IMP || 0) || (r.TOT_CON_IMP ?? null) === null || difiere(afuera + antes.IMPUESTO)) return null;
  if (difiere((antes.TOT_SAC_PRORRA || 0) - (previo?.TOT_SAC_PRORRA || 0))) return null;
  // El SAC cambia de un pago a otro: se compara sin él.
  const acum = (f) => { const ba = brutoYAportes(f, modo); return ba && { bruto: ba.bruto - (f.TOT_SAC_PRORRA || 0) - (f.IG_SAC_PRES || 0), aportes: ba.aportes - f.IG_RET_PRES }; };
  const a = acum(antes), b = acum(r), [suyos, deR] = [antes, r].map(aportesDelPago);
  if (!a || !b || suyos === null || deR === null) return null;
  return !difiere(a.bruto + r.TOT_CON_IMP - b.bruto - antes.TOT_CON_IMP) && !difiere(a.aportes + deR - b.aportes - suyos) ? antes : null;
}

/**
 * Lo que el sistema cuenta como ya retenido (`contaba`) y no sale de los pagos anteriores ni de otro empleo: en negativo, le falta contar.
 * Se mira hasta la última liquidación del mes con `acumAntes`, lo acumulado antes de cada pago; si el archivo no arranca en enero, desde
 * la última liquidación de su primer mes. Si en el medio falta un mes, no se compara. null si no se puede saber.
 * De un reingreso, `antesDeLaBaja` es lo que se le retuvo en el período anterior y `cobradoDespues`, lo que cobró desde que volvió.
 * `empatan`: el año arranca con dos liquidaciones y no se sabe cuál se calculó primero, así que lo retenido hasta ahí tampoco.
 */
function retenidoAfuera({ suyas, r, contaba, anio, period, acumAntes, mesesConPagos }) {
  const delMes = (f) => String(f.FEC_PAGO).slice(0, 7);
  const delAnio = suyas.filter(f => delMesFiscal(f).startsWith(`${anio}-`));
  // En una cesión el año arranca en el legajo anterior. Si el sistema no dice qué meses faltan, se mira que no haya un salto.
  let completo = !!delAnio.length && desdeElPrincipio(delAnio[0], anio, r) && delAnio.every(f => f.DESDE_EL_PRINCIPIO !== false || f.legajo === r.legajo);
  if (completo && r.DESDE_EL_PRINCIPIO === undefined) for (let m = mesDe(delAnio[0].FEC_PAGO); m < mesDe(r.FEC_PAGO); m++) completo &&= mesesConPagos.has(`${anio}-${String(m).padStart(2, '0')}`);
  const nada = { afuera: null, completo };
  let previas = delAnio.filter(f => f !== r && enOrdenDeCuenta(f, r) <= 0);
  // Lo que el sistema informa como retenido antes trae sumados los pagos a cuenta (impuesto al cheque, percepciones).
  const deAfuera = (f) => (f.RET_OTROS_EMP || 0) + (f.RETENIDO_ANTES === undefined ? 0 : f.PAGOS_A_CUENTA || 0);
  let venia = 0, otros = deAfuera(r), empatan = [];
  if (!completo) {
    // Un pago especial puede haberse calculado sin el mes anterior cerrado: se parte de la última liquidación del primer mes.
    const conCuenta = previas.filter(f => controlable(f) && !faltantes(f).length && calculo(f)), inicio = conCuenta.findLast(f => delMes(f) === delMes(conCuenta[0]));
    if (!inicio) return nada;
    if (delMes(inicio) === period) {     // todo en un mes: sólo se sabe si el acumulado quedó igual después de retener
      const enElMes = centavos(conCuenta.reduce((a, f) => a + f.IMPUESTO, 0));
      return enElMes > TOL && !difiere(contaba - acumAntes(conCuenta[0])) ? { afuera: -enElMes, completo } : nada;
    }
    previas = previas.slice(previas.indexOf(inicio));
    for (let m = mesDe(inicio.FEC_PAGO); m < mesDe(r.FEC_PAGO); m++) if (!mesesConPagos.has(`${anio}-${String(m).padStart(2, '0')}`)) return nada;
    venia = acumAntes(inicio); otros -= deAfuera(inicio);
    // Dos liquidaciones con la misma fecha de Ganancias (la mensual y un bono): no se sabe cuál se calculó primero. Si el año sigue desde la
    // otra, ésa trae adentro lo que retuvo ésta. Con los pagos de antes sí se sabe, y ahí se controla; también si ésta ya cuenta lo que retuvo
    // la otra: entonces vino después, y lo suyo no puede estar en la otra.
    empatan = conCuenta.filter(f => f !== inicio && f.CUENTA && f.CUENTA === inicio.CUENTA && delMes(f) === delMes(inicio) && difiere(acumAntes(f) + f.IMPUESTO - venia)).map(f => acumAntes(f) + f.IMPUESTO - deAfuera(f) - (venia + inicio.IMPUESTO - deAfuera(inicio)));
  }
  if (previas.some(f => (f.IMPUESTO ?? null) === null)) return nada;
  // Lo que en el mes vino imputado a otro no se sabe si ya está contado: vale de las dos maneras, y ese legajo se nombra aparte.
  // En una cesión, lo que retuvo la otra empresa puede venir como de otro empleo y estar también en sus filas: tampoco se resta dos veces.
  const suma = (fs) => fs.reduce((a, f) => a + f.IMPUESTO, 0), aparte = (f) => delMes(f) === period && !controlable(f);
  const firme = contaba - venia - otros - suma(previas.filter(f => !aparte(f))), repetido = suma(previas.filter(f => f.legajo !== r.legajo));
  // En un reingreso, lo que se le retuvo antes de la baja puede venir también como de otro empleo. Vale sólo si es justo eso: si de otro
  // empleo vino más, o menos, no se sabe qué parte es, y no se descuenta.
  const deLaFase = previas.filter(f => f.legajo === r.legajo && f.FEC_ALTA_EMPLEADO && r.FEC_ALTA_EMPLEADO && f.FEC_ALTA_EMPLEADO < r.FEC_ALTA_EMPLEADO);
  const antesDeLaBaja = !deLaFase.length ? 0 : suma(deLaFase) + (!completo && deLaFase[0] === previas[0] ? venia - deAfuera(previas[0]) : 0);
  const esLaMisma = antesDeLaBaja > TOL && !difiere(deAfuera(r) - deAfuera(deLaFase.at(-1)) - antesDeLaBaja);
  const valen = [0, suma(previas.filter(aparte))].flatMap(v => [firme - v, ...(repetido > TOL && repetido <= otros + TOL ? [firme - v + repetido] : []), ...(esLaMisma ? [firme - v + antesDeLaBaja] : [])]);
  valen.push(...empatan.map(v => firme - v).filter(v => !difiere(v)));
  return { afuera: centavos(valen.reduce((a, v) => (Math.abs(v) < Math.abs(a) ? v : a))), completo, antesDeLaBaja: centavos(antesDeLaBaja),
    empatan: empatan.length > 0,
    cobradoDespues: [...previas, r].filter(f => f.legajo === r.legajo && f.FEC_ALTA_EMPLEADO === r.FEC_ALTA_EMPLEADO).reduce((a, f) => a + (f.TOT_CON_IMP || 0), 0) };
}

// ── Columnas de la planilla y del CSV ────────────────────────────────────────

const escHtml = (str) => String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const importe = (key, label, extra = {}) => ({ key, label, band: 'Mes controlado', num: true, total: false, cell: f => escHtml(fmtNum(f[key])), csv: f => (f[key] === null || f[key] === undefined ? '' : fmtNum(f[key])), ...extra });

export const COLUMNAS_IMPUESTO = {
  // Sin fila de total: cada fila puede estar en un paso distinto de la cuenta.
  m4p_ganancias_impuesto: ({ legajo, obs }) => [legajo,
    { key: 'paso', label: 'Dónde se separa', band: 'Mes controlado', cell: f => escHtml(f.paso), csv: f => f.paso },
    importe('corresponde', 'Corresponde', { sub: 'recalculado' }),
    importe('sistema', 'Tomó el sistema'),
    importe('dif', 'Diferencia', { sub: 'sistema − recalculado', close: true }),
    importe('efecto', 'Efecto en la retención', { sub: 'de más (+) o de menos (−)' }),
    obs],
};
