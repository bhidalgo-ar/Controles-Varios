// meta4PaqueteAusentismo.js — Control 12 del paquete de Meta4, mitad "base":
// ausentismo cargado contra liquidado
//
// La lógica viene de `c12_ausentismo` de `correr_entregables_v3.py` (carpeta de
// Migraciones, fuera de este repo), reescrita en JS. La otra mitad del 12 (lo
// que informó el cliente en su planilla contra lo cargado) vive en otro módulo,
// que importa de acá `esAusencia` para reconocer las mismas novedades.
//
// Este archivo NO importa `meta4Paquete.js` (ése lo importa a éste): acá vive
// sólo la cuenta. `calcularAusentismo` recibe el paquete ya armado
// (`armarPaquete`), el período y las notas de contexto, y devuelve el resultado
// con la forma de los demás controles del paquete (`filas`, `notas`, `conteos`).
//
// Reglas que no se pueden perder:
//   · Una novedad de ausencia se reconoce por el NOMBRE del concepto
//     (enfermedad, faltas, licencias, accidente, examen…). Vacaciones queda
//     afuera: la mira el control 05.
//   · Lo cargado (cantidad de días u horas, con vigencia que toca el mes) se
//     compara contra el MISMO concepto en las pagas IMPUTADAS al mes, cualquiera
//     sea la fecha de pago, sumando por legajo.
//   · Con qué conceptos se liquida cada novedad se deduce de la historia del
//     acumulado: los que aparecen en el 90 % o más de las pagas con la novedad y
//     en el 5 % o menos de las demás, con un mínimo de 5 pagas con la novedad.
//     Con menos historia no se deduce nada y se dice.
//   · De esos conceptos se exige el de IMPORTE (lo típico pasa de 1.000 o tiene
//     centavos): un contador de días u horas no alcanza para darla por liquidada.
//   · Novedades que se liquidan siempre juntas son una sola: la principal es la
//     que más filas tiene en toda la tabla de novedades; las demás no se
//     comparan como novedad propia.
//   · Lo liquidado sin novedad cargada lo explica la tabla de ausentismos sólo
//     si el ausentismo es del mismo tipo.
//   · Una licencia que cruza el fin de mes no se compara entera contra un solo
//     mes: se mira lo cargado y lo liquidado en todos los meses que toca. Si
//     cierra, sale "probablemente explicado" con las fechas. Si el mes cierra
//     exacto y entre todos se liquidó más de lo cargado, sale como aviso, sin
//     contar como legajo para revisar: la cantidad puede ser por mes, o la
//     licencia pagarse dos veces. En los paquetes reales mirados ninguna
//     novedad cruza de mes: la licencia prolongada se carga en una por mes
//     (D-167).
//   · Sin ausencias cargadas ni liquidadas en el mes, el control no aplica: es
//     un resultado válido y se informa (no es un error ni un verde).

import { fechaPaquete, numPaquete } from '../parsers/meta4PaqueteParser.js';
import { formatAmount as fmtNum } from '../utils/currency.js';
import { legajosDeFilas } from './consolidate.js';

/** Novedad de ausencia: el nombre del concepto habla de alguna de estas cosas. */
export const AUSENCIA_RE = /enferm|enf\.|falta|ausen|accid|licen|\blic\b|permiso|examen|mudanza|matern|patern|suspen|injustif|duelo|casam|nacim|inasist|donac|excedenc/i;
/** …y no de éstas: vacaciones va por el 05; lo demás no es una ausencia. El precio o el valor del día («Precio dia de ausencia») lo tienen todos. */
export const NO_AUSENCIA_RE = /vacac|indem|subsidio|^\s*(precio|valor)\b/i;
/** Pagas con la novedad en la historia para deducir con qué conceptos se liquida. */
export const VINCULO_MIN_CASOS = 5;
/** El concepto aparece en al menos el 90 % de las pagas con la novedad… */
export const VINCULO_CON = 0.90;
/** …y en no más del 5 % de las pagas sin ella. */
export const VINCULO_SIN = 0.05;
/** Un concepto es de importe (y no un contador de días u horas) si lo típico pasa de esto. */
export const IMPORTE_MINIMO = 1000;
/** Lo cargado contra lo liquidado: un centavo. */
const TOL_IGUAL = 0.01;
/** Pagas que se miran para lo liquidado: con pago desde dos meses antes del controlado (como el script). */
const MESES_PAGO_ATRAS = 2;
/** Ventana donde se buscan las filas guardadas por número de concepto (no hay otra forma de recorrerlas todas). */
const MESES_RC_ATRAS = 36, MESES_RC_ADELANTE = 12;
/**
 * Una vigencia más larga que esto (o con un fin de relleno, 31/12/2999) es una novedad permanente, no una licencia que
 * cruza de mes. Los 12 meses son una elección nuestra, no salen del script, de una norma ni de un archivo real: con ese
 * corte entran las licencias largas y quedan afuera las novedades sin fin. CRITERIO A CONFIRMAR con Guille.
 */
const MESES_LICENCIA_MAX = 12;

const ESP = ' (específico del cliente)';

const idNum = (v) => String(v ?? '').trim().replace(/\.0+$/, '');
const esNumero = (id) => /^-?\d+$/.test(id);
const ultimoDia = (period) => {
  const [a, m] = period.split('-').map(Number);
  return `${period}-${String(new Date(Date.UTC(a, m, 0)).getUTCDate()).padStart(2, '0')}`;
};
const mesMas = (period, k) => {
  const [a, m] = period.split('-').map(Number);
  const d = new Date(Date.UTC(a, m - 1 + k, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};
/** Cuántos meses hay de un mes al otro ('AAAA-MM'). */
const mesesEntre = (a, b) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7));
/** 'AAAA-MM-DD' → 'DD/MM/AAAA', como lo lee el analista. */
const dmy = (iso) => iso.split('-').reverse().join('/');
/** Redondeo a centavos sin el residuo del float (para mostrar). */
const centavos = (v) => {
  const s = v < 0 ? -1 : 1;
  return (s * Math.round(Number((Math.abs(v) * 100).toPrecision(12)))) / 100 || 0;
};
/** Un valor sin el residuo del float, con 6 decimales: es lo que se compara. */
const exacto = (v) => Math.round(v * 1e6) / 1e6 || 0;
const plural = (n, uno, muchos) => `${n} ${n === 1 ? uno : muchos}`;
const porNumero = (a, b) => Number(a) - Number(b) || String(a).localeCompare(String(b));
const porLegajo = (a, b) => String(a).localeCompare(String(b), 'es', { numeric: true });
const sinTildes = (txt) => String(txt ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** "NOMBRE DEL CONCEPTO (1234)", como lo escribe el script. */
const conNombre = (p, id) => `${p.nombreConcepto(id).trim() || 'concepto'} (${id})`;

/** ¿El nombre es el de una novedad de ausencia? (sin vacaciones, indemnizaciones ni subsidios) */
export function nombreEsAusencia(nombre) {
  const n = String(nombre ?? '').trim();
  return !!n && AUSENCIA_RE.test(n) && !NO_AUSENCIA_RE.test(n);
}

/**
 * ¿El concepto es una novedad de ausencia? (`_es_ausencia` del script.) Se
 * decide por el nombre del concepto en el catálogo del paquete. `excluidos`:
 * números de concepto que el cliente declaró que no son una ausencia
 * (parámetro no_son_ausencia).
 *
 * @param {object} p - el paquete armado (usa `nombreConcepto`)
 * @param {string|number} idc
 * @param {Iterable<string|number>} [excluidos]
 */
export function esAusencia(p, idc, excluidos) {
  const id = idNum(idc);
  if (excluidos) for (const x of excluidos) if (idNum(x) === id) return false;
  return nombreEsAusencia(p.nombreConcepto(id));
}

/**
 * Con corte por empresa: ¿el legajo es de otra empresa de la base al cierre del
 * mes? Sin historia de empresas no se puede saber y el legajo se queda.
 */
function esDeOtraEmpresa(p, leg, period) {
  if (!p.empresasSel.length) return false;
  const emp = p.empresaEl(leg, ultimoDia(period));
  return emp !== null && !p.empresasSel.includes(emp);
}

/**
 * Valor de un parámetro del cliente. Si el parámetro todavía no está declarado
 * en la app (los de `PARAMETROS_AUSENTISMO` los suma quien integra el módulo),
 * vale su valor por defecto: no hay forma de que un cliente lo haya cargado.
 */
function parametro(p, nombre, porDefecto, lista, leg, period) {
  if (!p.parametros?.valores || !(nombre in p.parametros.valores)) return porDefecto;
  return leg === undefined ? p.usarParam(nombre, lista) : p.usarParam(nombre, lista, leg, period);
}

// ── Qué necesita el control ──────────────────────────────────────────────────

/** ¿El paquete trae los nombres de los tipos de ausentismo? (el portero los escribe con uno de los dos nombres) */
const tiposAusentismo = (p) => p.tablas.tipos_ausentismo || p.tablas.tipos_ausentis || null;

/**
 * Lo que `evaluarNecesidades` (meta4Paquete.js) lee para decir si el control
 * puede correr. Mismo formato que `NECESIDADES`. `meses: 1`: el script lee toda
 * la historia que traiga el acumulado (el portero baja 14 meses) pero no exige
 * ninguna cantidad: con poca historia no deduce con qué se liquida cada novedad
 * y lo dice.
 */
export const NECESIDADES_AUSENTISMO = {
  m4p_ausentismo: {
    tablas: ['acumulado_largo', 'conceptos', 'val_incidencia'], meses: 1, anclas: [],
    opcionales: [
      { tabla: 'ausentismos', falta: p => !p.tablas.ausentismos,
        sinElla: 'no puede explicar con la tabla de ausentismos lo liquidado sin novedad cargada' },
      { tabla: 'tipos_ausentismo', falta: p => !!p.tablas.ausentismos && !tiposAusentismo(p),
        sinElla: 'no identifica el tipo de cada ausentismo de la tabla: no puede informar si explica lo liquidado sin novedad cargada' },
    ],
    pide: [], archivos: [],
  },
};

export const TITULOS_AUSENTISMO = {
  m4p_ausentismo: 'Ausentismo cargado contra liquidado',
};

/**
 * Parámetros por cliente que suma este control, con la forma de las entradas de
 * `PARAM_DEFS` (meta4Parametros.js). Además usa `ausencias_en_liquidacion`, que
 * ya existe: hay que sumarle 'm4p_ausentismo' a sus `controles`.
 */
export const PARAMETROS_AUSENTISMO = {
  no_son_ausencia: {
    // Que exista esta lista se decidió sin Guille: a revisar.
    default: [], tipo: 'columnas', controles: ['m4p_ausentismo'],
    label: 'Conceptos que no son ausencia',
    ayuda: 'Conceptos cuyo nombre parece una ausencia y no lo es, como un franco compensatorio. Ausentismo no los compara. Números de concepto separados por coma.',
  },
};

// ── Las pagas ────────────────────────────────────────────────────────────────

/**
 * Todas las pagas del paquete, una por legajo, fecha de pago y de imputación
 * (si la paga vino partida en dos tipos de pago, se suman), con lo guardado por
 * columna y lo guardado por número de concepto.
 */
function todasLasPagas(p, period) {
  const pagas = new Map();
  const paga = (leg, pago, imput) => {
    const k = `${leg}|${pago}|${imput ?? ''}`;
    if (!pagas.has(k)) pagas.set(k, { leg, pago, imput: imput || null, cols: new Map(), concs: new Map() });
    return pagas.get(k);
  };
  for (const t of p.todasLasEntradas()) {
    const cols = paga(t.leg, t.pago, t.imput).cols;
    for (const [c, v] of t.cols) cols.set(c, (cols.get(c) || 0) + v);
  }
  const meses = new Set(p.mesesConPagos || []);
  for (let k = -MESES_RC_ATRAS; k <= MESES_RC_ADELANTE; k++) meses.add(mesMas(period, k));
  for (const mes of meses) {
    for (const leg of p.legajosRc(mes)) {
      for (const e of p.entradasRc(leg, mes)) {
        const concs = paga(leg, e.pago, e.imput).concs;
        for (const [c, v] of e.concs) concs.set(c, (concs.get(c) || 0) + v);
      }
    }
  }
  return pagas;
}

/** Columna del acumulado → números de concepto que graban en ella. */
function conceptosPorColumna(p) {
  const out = new Map();
  for (const idCrudo of p.conceptos.keys()) {
    const id = idNum(idCrudo);
    if (!esNumero(id)) continue;
    const col = p.colConcepto(id);
    if (!col) continue;
    if (!out.has(col)) out.set(col, []);
    out.get(col).push(id);
  }
  return out;
}

/** Concepto → valor de una paga, sólo los que tienen valor distinto de cero. */
function conceptosDeLaPaga(paga, idsDeColumna) {
  const out = new Map();
  for (const [col, v] of paga.cols) {
    for (const id of idsDeColumna.get(col) || []) out.set(id, (out.get(id) || 0) + v);
  }
  for (const [id, v] of paga.concs) out.set(id, (out.get(id) || 0) + v);
  for (const [id, v] of out) if (exacto(v) === 0) out.delete(id);
  return out;
}

/** ¿El valor parece un importe y no una cantidad de días u horas? (pasa de 1.000 o tiene centavos que no son ,50) */
function pareceImporte(v) {
  const a = Math.abs(v);
  if (a > IMPORTE_MINIMO) return true;
  const frac = Math.round((a % 1) * 1e4) / 1e4;
  return frac !== 0 && frac !== 0.5 && frac !== 1;
}

// ── La licencia que cruza el fin de mes ──────────────────────────────────────

/**
 * Lo cargado y lo liquidado de una novedad de un legajo en TODOS los meses que
 * toca una licencia que cruza el fin de mes. `null` si ninguna de las del mes
 * cruza. La ventana crece mientras otra novedad del legajo la pise, para que las
 * dos puntas cuenten las mismas licencias.
 *
 * @param {{ desde: string, hasta: string|null, valor: number|null }[]} novedades - las del legajo y concepto, de cualquier mes
 * @param {string} period
 * @param {(mes: string) => number} liquidadoEn - lo liquidado de ese concepto en las pagas imputadas a un mes
 * @param {(mes: string) => boolean} hayPagas - ¿el paquete trae pagas imputadas a ese mes?
 */
function licenciaCruzada(novedades, period, liquidadoEn, hayPagas) {
  const conMeses = novedades.map(x => {
    const a = x.desde.slice(0, 7), z = x.hasta ? x.hasta.slice(0, 7) : a;
    const cruza = z > a && mesesEntre(a, z) < MESES_LICENCIA_MAX;
    return { ...x, a, z: cruza ? z : a, cruza };
  });
  const delMes = conMeses.filter(x => x.cruza && x.a <= period && x.z >= period);
  if (!delMes.length) return null;
  let a = delMes.map(x => x.a).sort()[0], z = delMes.map(x => x.z).sort().pop();
  let dentro = [], antes = -1;
  while (dentro.length !== antes) {
    antes = dentro.length;
    dentro = conMeses.filter(x => x.a <= z && x.z >= a);
    for (const x of dentro) { if (x.a < a) a = x.a; if (x.z > z) z = x.z; }
  }
  const meses = [];
  for (let m = a; m <= z; m = mesMas(m, 1)) meses.push(m);
  const liquidado = meses.map(mes => ({ mes, valor: exacto(liquidadoEn(mes)) }));
  const faltan = meses.filter(m => !hayPagas(m));
  return {
    fechas: delMes.map(x => `del ${dmy(x.desde)} al ${dmy(x.hasta)}`).join(' y '),
    cargado: exacto(dentro.reduce((t, x) => t + (x.valor ?? 0), 0)),
    liquidado: exacto(liquidado.reduce((t, x) => t + x.valor, 0)),
    // Con un mes sin pagas en el paquete o una cantidad ilegible, la suma no alcanza para decir que falta algo.
    completa: !faltan.length && dentro.every(x => x.valor !== null),
    faltan,
    detalle: liquidado.map(x => `${fmtNum(centavos(x.valor))} en ${x.mes.slice(5)}/${x.mes.slice(0, 4)}`).join(', '),
  };
}

// ── 12 Ausentismo cargado contra liquidado ──────────────────────────────────

/**
 * 12 (mitad base): las novedades de ausencia cargadas para el mes contra el
 * mismo concepto en las pagas imputadas al mes, por legajo, y que esas pagas
 * tengan los conceptos de importe con que la novedad se liquida siempre.
 */
export function calcularAusentismo(p, period, notasBase = []) {
  const ini = `${period}-01`, fin = ultimoDia(period);
  const parametrosCliente = [];
  const excluidos = new Set((parametro(p, 'no_son_ausencia', [], parametrosCliente) || []).map(idNum));
  const esAus = (id) => esAusencia(p, id, excluidos);
  const excluidosUsados = new Set();

  // 1. Novedades de ausencia con vigencia en el mes: cantidad cargada por legajo y novedad.
  const cargado = new Map();           // 'legajo|novedad' → { leg, idn, valor, ilegible }
  const novedadesDe = new Map();       // 'legajo|novedad' → todas sus novedades, de cualquier mes (para la licencia que cruza de mes)
  const enIncidencia = new Map();      // concepto → filas en toda la tabla de novedades
  const cont = { conceptoIlegible: 0, fechaIlegible: 0, valorIlegible: 0, otraEmpresa: 0 };
  for (const r of p.tablas.val_incidencia || []) {
    const idn = idNum(r.ID_CONCEPTO);
    if (!esNumero(idn)) { cont.conceptoIlegible++; continue; }
    enIncidencia.set(idn, (enIncidencia.get(idn) || 0) + 1);
    if (excluidos.has(idn) && nombreEsAusencia(p.nombreConcepto(idn))) excluidosUsados.add(idn);
    if (!esAus(idn)) continue;
    const crudoIni = String(r.FEC_INICIO ?? '').trim(), crudoFin = String(r.FEC_FIN ?? '').trim();
    const i = fechaPaquete(crudoIni), f = fechaPaquete(crudoFin);
    // Una fecha escrita que no se puede leer no es "sin fecha": se cuenta y se dice.
    if ((crudoIni && !i) || (crudoFin && !f)) { cont.fechaIlegible++; continue; }
    const leg = p.keyFn(r.ID_EMPLEADO);
    const k = `${leg}|${idn}`;
    const crudo = String(r.VALOR ?? '').trim();
    const val = crudo === '' ? 0 : numPaquete(crudo);
    if (i) {
      if (!novedadesDe.has(k)) novedadesDe.set(k, []);
      novedadesDe.get(k).push({ desde: i, hasta: f, valor: val });
    }
    if ((i && i > fin) || (f && f < ini)) continue;
    if (!cargado.has(k)) cargado.set(k, { leg, idn, valor: 0, ilegible: false });
    if (val === null) { cont.valorIlegible++; cargado.get(k).ilegible = true; continue; }   // no vale cero
    cargado.get(k).valor += val;
  }

  // 2. Las pagas imputadas al mes (cualquier fecha de pago, desde dos meses antes).
  const idsDeColumna = conceptosPorColumna(p);
  const pagas = todasLasPagas(p, period);
  const desde = mesMas(period, -MESES_PAGO_ATRAS);
  const pagasMes = [];                 // { leg, pago, imput, valores: Map(concepto → valor) }
  const pagasMesDe = new Map();        // legajo → [paga]
  for (const x of pagas.values()) {
    // Sin fecha de imputación, la paga es del mes en que se pagó.
    if ((x.imput || x.pago).slice(0, 7) !== period || x.pago.slice(0, 7) < desde) continue;
    const pm = { leg: x.leg, pago: x.pago, valores: conceptosDeLaPaga(x, idsDeColumna) };
    pagasMes.push(pm);
    if (!pagasMesDe.has(x.leg)) pagasMesDe.set(x.leg, []);
    pagasMesDe.get(x.leg).push(pm);
  }
  // Con corte por empresa, lo cargado a un legajo de otra empresa de la base no es de esta corrida.
  for (const [k, x] of [...cargado]) {
    if (!pagasMesDe.has(x.leg) && esDeOtraEmpresa(p, x.leg, period)) { cargado.delete(k); cont.otraEmpresa++; }
  }
  let novConceptos = new Set([...cargado.values()].map(x => x.idn));
  for (const pm of pagasMes) {
    for (const id of pm.valores.keys()) if (enIncidencia.has(id) && esAus(id)) novConceptos.add(id);
  }

  const notas = [...notasBase];
  const notaExcluidos = () => {
    if (!excluidosUsados.size) return;
    notas.push(`No se miran como ausencia, porque el cliente declaró que no lo son (no_son_ausencia${ESP}): `
      + `${[...excluidosUsados].sort(porNumero).map(i => conNombre(p, i)).join('; ')}.`);
  };
  const notasDeLectura = (fueraDeLegajo) => {
    if (cont.conceptoIlegible) notas.push(`${plural(cont.conceptoIlegible, 'fila', 'filas')} de val_incidencia sin un número de concepto legible quedaron afuera.`);
    if (cont.fechaIlegible) {
      notas.push(`${plural(cont.fechaIlegible, 'novedad de ausencia', 'novedades de ausencia')} con una fecha de vigencia ilegible no se ${cont.fechaIlegible === 1 ? 'pudo' : 'pudieron'} controlar: no se sabe si ${cont.fechaIlegible === 1 ? 'es' : 'son'} del mes.`);
      fueraDeLegajo.push(`${plural(cont.fechaIlegible, 'novedad de ausencia', 'novedades de ausencia')} con la fecha de vigencia ilegible`);
    }
    if (cont.otraEmpresa) notas.push(`${plural(cont.otraEmpresa, 'novedad de ausencia', 'novedades de ausencia')} de legajos de otra empresa de la base quedaron afuera.`);
  };

  if (!novConceptos.size) {
    const fueraDeLegajo = [];
    notas.push('Novedad de ausencia = concepto cargado en val_incidencia cuyo nombre habla de enfermedad, faltas, licencias, accidente, examen, etc. (vacaciones va por el control de vacaciones).');
    notaExcluidos();
    notasDeLectura(fueraDeLegajo);
    const base = { controlId: 'm4p_ausentismo', period, filas: [], notas, parametrosCliente, conteos: { evaluados: 0, alertas: 0 } };
    // Si hubo novedades de ausencia que no se pudieron leer, no es "no aplica": no se pudo comparar a nadie.
    if (fueraDeLegajo.length) return { ...base, fueraDeLegajo, sinComparables: true };
    return { ...base, sinMovimientos: true, sinDato: 'ninguna novedad de ausencia cargada ni liquidada en el mes.' };
  }

  // 3. Historia: con qué conceptos se liquida cada novedad.
  let total = 0, columnasCompartidas = false;
  const cuentaTodas = new Map();       // concepto → pagas de la historia donde tiene valor
  const deImporte = new Map();         // …y en cuántas de ésas parece un importe
  const casos = new Map([...novConceptos].map(n => [n, 0]));
  const cuentaCon = new Map([...novConceptos].map(n => [n, new Map()]));
  for (const ids of idsDeColumna.values()) if (ids.length > 1) columnasCompartidas = true;
  for (const x of pagas.values()) {
    const vals = conceptosDeLaPaga(x, idsDeColumna);
    if (!vals.size) continue;
    total++;
    for (const [id, v] of vals) {
      cuentaTodas.set(id, (cuentaTodas.get(id) || 0) + 1);
      if (pareceImporte(v)) deImporte.set(id, (deImporte.get(id) || 0) + 1);
    }
    for (const n of novConceptos) {
      if (!vals.has(n)) continue;
      casos.set(n, casos.get(n) + 1);
      const cc = cuentaCon.get(n);
      for (const id of vals.keys()) if (id !== n) cc.set(id, (cc.get(id) || 0) + 1);
    }
  }
  const vinculos = new Map();          // novedad → conceptos con que se liquida (sólo con historia suficiente)
  for (const n of novConceptos) {
    const con = casos.get(n);
    if (con < VINCULO_MIN_CASOS) continue;
    const sinN = Math.max(total - con, 1);
    const colN = p.colConcepto(n);
    vinculos.set(n, [...cuentaCon.get(n)]
      // Un concepto que graba en la misma columna que la novedad no es "otro concepto": no se distingue de ella.
      .filter(([id, x]) => !(colN && p.colConcepto(id) === colN)
        && x / con >= VINCULO_CON && (cuentaTodas.get(id) - x) / sinN <= VINCULO_SIN)
      .map(([id]) => id).sort(porNumero));
  }

  // Novedades vinculadas entre sí (se liquidan siempre juntas) son una sola: la
  // principal es la que más filas tiene en toda la tabla de novedades; las demás
  // dependen de ella y no se comparan como novedad propia, aunque alguien las
  // haya cargado a mano en el mes.
  const orden = [...novConceptos].sort(porNumero);
  const grupo = new Map(orden.map(n => [n, n]));
  const raiz = (n) => { while (grupo.get(n) !== n) n = grupo.get(n); return n; };
  for (const n of orden) for (const i of vinculos.get(n) || []) if (grupo.has(i)) grupo.set(raiz(i), raiz(n));
  const principal = new Map();
  for (const n of orden) {
    const r = raiz(n);
    if (!principal.has(r) || (enIncidencia.get(n) || 0) > (enIncidencia.get(principal.get(r)) || 0)) principal.set(r, n);
  }
  const dependientes = new Map();      // novedad → su principal
  for (const n of orden) if (principal.get(raiz(n)) !== n) dependientes.set(n, principal.get(raiz(n)));
  const cargadoDep = new Map();        // dependiente → legajos que la cargaron directo este mes
  for (const [k, x] of [...cargado]) {
    if (!dependientes.has(x.idn)) continue;
    cargadoDep.set(x.idn, (cargadoDep.get(x.idn) || 0) + 1);
    cargado.delete(k);
  }
  novConceptos = new Set(orden.filter(n => !dependientes.has(n)));

  // Vinculados de importe (lo típico en la historia pasa de 1.000 o tiene centavos) y de unidades (días, horas).
  const vinImporte = new Map([...novConceptos].map(n => [n,
    (vinculos.get(n) || []).filter(i => (deImporte.get(i) || 0) * 2 > (cuentaTodas.get(i) || 0))]));

  const liquidado = new Map();         // 'legajo|novedad' → cantidad liquidada en las pagas imputadas al mes
  for (const pm of pagasMes) {
    for (const n of novConceptos) {
      if (!pm.valores.has(n)) continue;
      const k = `${pm.leg}|${n}`;
      liquidado.set(k, (liquidado.get(k) || 0) + pm.valores.get(n));
    }
  }
  for (const [k, v] of liquidado) if (exacto(v) === 0) liquidado.delete(k);

  // La tabla de ausentismos de Meta4: sólo explica lo liquidado sin novedad cargada.
  const hayAus = !!p.tablas.ausentismos;
  const tiposTabla = tiposAusentismo(p);
  const tipos = new Map((tiposTabla || []).map(r => [String(r.ID_TIPO_AUSENTISMO ?? '').trim(), String(r.N_TIPO_AUSENTISMO ?? '').trim()]));
  const ausSinFin = hayAus && p.tablas.ausentismos.length > 0 && !('FEC_FIN' in p.tablas.ausentismos[0]);
  const ausLeg = new Map();            // legajo → [{ tipo, txt }]
  let ausDelMes = 0;
  for (const r of p.tablas.ausentismos || []) {
    const i = fechaPaquete(r.FEC_INICIO), f = fechaPaquete(r.FEC_FIN);
    if ((i || fin) > fin || (f || fin) < ini) continue;
    ausDelMes++;
    const t = String(r.ID_TIPO_AUSENTISMO ?? '').trim();
    const leg = p.keyFn(r.ID_EMPLEADO);
    if (!ausLeg.has(leg)) ausLeg.set(leg, []);
    ausLeg.get(leg).push({ tipo: tipos.get(t) || '', txt: `${tipos.get(t) || 'sin nombre'} (tipo ${t}, desde ${i || 'sin fecha'})` });
  }

  // La licencia que cruza el fin de mes se compara contra lo liquidado en todos los meses que toca.
  const mesDe = (x) => (x.imput || x.pago).slice(0, 7);
  const mesesConPagas = new Set([...pagas.values()].map(mesDe));
  const pagasDe = new Map();           // legajo → todas sus pagas
  for (const x of pagas.values()) (pagasDe.get(x.leg) || pagasDe.set(x.leg, []).get(x.leg)).push(x);
  const cruceDeMes = (leg, n) => licenciaCruzada(novedadesDe.get(`${leg}|${n}`) || [], period,
    mes => (pagasDe.get(leg) || []).filter(x => mesDe(x) === mes).reduce((t, x) => t + (conceptosDeLaPaga(x, idsDeColumna).get(n) || 0), 0),
    mes => mesesConPagas.has(mes));

  // ¿El concepto se guarda en el acumulado? Si no, "no aparece" no quiere decir "no se liquidó".
  const seGuarda = (id) => !!p.colConcepto(id) || p.conceptosRc.has(id);

  // 4. Hallazgos, uno por legajo y novedad.
  const filas = [];
  const legajos = new Set(), comparados = new Set();
  const partes = (k) => { const i = k.lastIndexOf('|'); return [k.slice(0, i), k.slice(i + 1)]; };
  const claves = [...new Set([...cargado.keys(), ...liquidado.keys()])]
    .sort((a, b) => porLegajo(partes(a)[0], partes(b)[0]) || porNumero(partes(a)[1], partes(b)[1]));
  let sinLiquidar = 0, sinCarga = 0, distintos = 0, sinImporte = 0, noComparables = 0, cruzan = 0, pagadasDeMas = 0, porConfirmar = 0;
  for (const k of claves) {
    const [leg, n] = partes(k);
    legajos.add(leg);
    const c = cargado.get(k);
    const ca = c && !c.ilegible ? exacto(c.valor) : null;
    const li = liquidado.has(k) ? exacto(liquidado.get(k)) : null;
    const nom = conNombre(p, n);
    const conQue = vinculos.has(n) ? (vinImporte.get(n).length ? vinImporte.get(n).join(', ') : 'ninguno de importe') : 'historia insuficiente';
    const fila = { legajo: leg, novedad: nom, cargado: ca === null ? null : centavos(ca), liquidado: li === null ? null : centavos(li),
      diferencia: null, conQue, alerta: false, sugerencia: null, obs: '' };
    filas.push(fila);
    const hallazgo = (sugerencia, obs, extra = {}) => Object.assign(fila, { alerta: true, sugerencia, obs: fila.obs ? `${fila.obs} ${obs}` : obs, ...extra });
    if (c?.ilegible) {
      noComparables++;
      hallazgo(null, `Tiene cargada ${nom} con un valor que no se puede leer: no se pudo comparar contra lo liquidado (no se toma como cero).`, { noComparable: true });
      continue;
    }
    if (li === null && !seGuarda(n)) {
      // No hay contra qué comparar: el concepto no deja rastro en el acumulado del paquete.
      noComparables++;
      hallazgo(null, `Cargó ${fmtNum(centavos(ca))} de ${nom} y no se puede saber si la liquidación lo tomó: el concepto no se guarda en el acumulado del paquete.`, { noComparable: true });
      continue;
    }
    comparados.add(leg);
    const cruce = ca === null ? null : cruceDeMes(leg, n);
    if (cruce) cruzan++;
    const deMas = !!cruce && cruce.liquidado - cruce.cargado > TOL_IGUAL;
    if (deMas) pagadasDeMas++;
    /** La sugerencia de una diferencia y su explicación cuando la licencia cruza de mes (sin cruce, la de siempre). */
    const conCruce = (sugerencia, obs) => {
      if (!cruce) return hallazgo(sugerencia, obs);
      // `caso`: cómo se junta en los motivos de la pantalla; sin esto diría que el mes no la tomó, y puede estar en el otro.
      const cierra = Math.abs(cruce.liquidado - cruce.cargado) <= TOL_IGUAL;
      fila.caso = deMas ? 'licencia que cruza de mes con más liquidado que cargado' : cierra ? 'licencia repartida entre dos o más meses' : 'licencia que cruza de mes y no cierra';
      const base = `${obs} La licencia cruza de mes (${cruce.fechas}): en los meses que toca se cargó ${fmtNum(centavos(cruce.cargado))} y se liquidó ${fmtNum(centavos(cruce.liquidado))} (${cruce.detalle})`;
      if (deMas) return hallazgo(sugerencia, `${base}, más de lo cargado: ¿se pagó dos veces?`);
      if (cierra) return hallazgo('explicado', `${base}: entre los dos coincide.`);
      if (cruce.completa) return hallazgo(sugerencia, `${base}: falta liquidar la diferencia.`);
      const porQue = cruce.faltan.length ? `el paquete no trae pagas de ${cruce.faltan.map(m => `${m.slice(5)}/${m.slice(0, 4)}`).join(', ')}` : 'otra novedad de la misma licencia tiene la cantidad ilegible';
      // Sin nada liquidado en ningún mes no hay reparto que explique nada.
      return hallazgo(cruce.liquidado === 0 ? null : 'explicado', `${base}. No se pudo confirmar: ${porQue}.`);
    };
    if (li === null) {
      if (!pagasMesDe.has(leg)) {
        sinLiquidar++;
        conCruce(null, `Cargó ${fmtNum(centavos(ca))} de ${nom} y el legajo no tiene pagas imputadas al mes.`);
      } else if (ca !== 0) {
        sinLiquidar++;
        conCruce('real', `Cargó ${fmtNum(centavos(ca))} de ${nom} y la liquidación del mes no lo tomó.`);
      }
      continue;
    }
    if (ca === null) {
      sinCarga++;
      const liq = `La liquidación del mes tiene ${fmtNum(centavos(li))} de ${nom}`;
      const delLegajo = ausLeg.get(leg) || [];
      // Un ausentismo lo explica sólo si es del mismo tipo: alguna palabra larga de su nombre está en el concepto.
      const nombreConcepto = sinTildes(p.nombreConcepto(n));
      const delTipo = delLegajo.filter(a => (sinTildes(a.tipo).match(/[a-z]{5,}/g) || []).some(w => nombreConcepto.includes(w)));
      if (delTipo.length) {
        hallazgo('explicado', `${liq} sin novedad cargada: el legajo tiene en la tabla de ausentismos ${delTipo.map(a => a.txt).join('; ')}.`);
      } else if (parametro(p, 'ausencias_en_liquidacion', false, parametrosCliente, leg, period)) {
        // El cliente liquida las ausencias como conceptos de la liquidación, sin cargarlas como novedad.
        hallazgo('explicado', `${liq} sin novedad cargada con vigencia en el mes: en este cliente las ausencias vienen como conceptos de la liquidación (ausencias_en_liquidacion${ESP}).`, { especifico: true });
      } else if (delLegajo.length) {
        hallazgo(null, `${liq} sin novedad cargada con vigencia en el mes; el legajo tiene en la tabla de ausentismos ${delLegajo.map(a => a.txt).join('; ')}, `
          + (tiposTabla ? 'que no es de ese tipo.' : 'y el paquete no trae los nombres de los tipos de ausentismo: no se puede saber si es de ese tipo.'));
      } else {
        hallazgo(null, `${liq} sin novedad cargada con vigencia en el mes${hayAus ? ' ni ausentismo en la tabla' : ' (el paquete no trae la tabla de ausentismos)'}.`);
      }
      continue;
    }
    const dif = exacto(li - ca);
    fila.diferencia = centavos(dif);
    if (Math.abs(dif) > TOL_IGUAL) {
      distintos++;
      conCruce('real', `Cargó ${fmtNum(centavos(ca))} de ${nom} y la liquidación del mes tomó ${fmtNum(centavos(li))}.`);
    } else if (deMas) {
      // El mes cierra solo y entre los meses que toca se liquidó más de lo cargado. Si la cantidad se carga por mes está
      // bien; si es la de toda la licencia, se pagó dos veces. No está confirmado cómo la guarda Meta4: se avisa, no se decide.
      Object.assign(fila, { aviso: true, caso: 'licencia que cruza de mes con más liquidado que cargado',
        obs: `Cargó ${fmtNum(centavos(ca))} de ${nom} y la liquidación del mes tomó lo mismo. La licencia cruza de mes (${cruce.fechas}): en los meses que toca se cargó ${fmtNum(centavos(cruce.cargado))} y se liquidó ${fmtNum(centavos(cruce.liquidado))} (${cruce.detalle}). `
          + 'Si la cantidad se carga por mes, está bien; si es la de toda la licencia, ¿se pagó dos veces? No se pudo confirmar.' });
    }
    // En las pagas del mes donde está la novedad tienen que estar los importes con que se liquida siempre.
    const conNovedad = (pagasMesDe.get(leg) || []).filter(pm => pm.valores.has(n));
    const faltan = vinImporte.get(n).filter(i => !conNovedad.some(pm => pm.valores.has(i)));
    if (faltan.length) {
      sinImporte++;
      hallazgo(fila.sugerencia, `Liquidó ${fmtNum(centavos(li))} de ${nom} y en esas pagas ${faltan.map(i => `falta ${conNombre(p, i)}`).join('; ')}; se liquida siempre con ese importe.`);
      delete fila.aviso;
    }
    if (fila.aviso) porConfirmar++;
  }

  // Notas.
  const legajosDe = (n) => new Set(claves.filter(k => partes(k)[1] === n).map(k => partes(k)[0])).size;
  const comoSeLiquida = (n) => {
    if (!vinculos.has(n)) return `historia insuficiente: ${plural(casos.get(n) || 0, 'paga', 'pagas')}`;
    const todos = vinculos.get(n), imp = vinImporte.get(n);
    if (!todos.length) return 'sin conceptos que se liquiden siempre con ella';
    const unidades = todos.filter(i => !imp.includes(i));
    return `se liquida con ${[imp.length ? `importes ${imp.slice(0, 6).join(', ')}` : '', unidades.length ? `unidades ${unidades.join(', ')}` : ''].filter(Boolean).join('; ')}`;
  };
  const conDiferencia = new Set(filas.filter(f => f.alerta).map(f => f.legajo)).size;
  notas.push(`${plural(legajos.size, 'legajo', 'legajos')} con ausencias cargadas o liquidadas en el mes; ${conDiferencia} con diferencia entre lo cargado y lo liquidado.`);
  notas.push(`Novedades de ausencia del mes: ${[...novConceptos].sort(porNumero).map(n => `${conNombre(p, n)} (${plural(legajosDe(n), 'legajo', 'legajos')}; ${comoSeLiquida(n)})`).join('; ')}.`);
  notas.push(`De los conceptos con que se liquida cada novedad se exige el de importe (lo típico en la historia pasa de ${fmtNum(IMPORTE_MINIMO)} o tiene centavos); los contadores de días u horas no alcanzan para darla por liquidada.`);
  if (dependientes.size) {
    notas.push(`No se comparan como novedad propia porque se liquidan siempre con otra, que es la que más se carga: ${[...dependientes].sort((a, b) => porNumero(a[0], b[0]))
      .map(([i, pr]) => `${conNombre(p, i)}, con la ${pr}${cargadoDep.get(i) ? `; ${plural(cargadoDep.get(i), 'legajo la cargó', 'legajos la cargaron')} directo este mes` : ''}`).join('. ')}.`);
  }
  notas.push(`Cantidades (días u horas) cargadas en val_incidencia con vigencia en el mes contra el mismo concepto en las pagas imputadas al mes (con pago desde ${desde}). `
    + `Los conceptos con que se liquida cada novedad salen de la historia del acumulado (${plural(total, 'paga', 'pagas')}): aparecen en el ${Math.round(VINCULO_CON * 100)} % o más de las pagas con la novedad `
    + `y en el ${Math.round(VINCULO_SIN * 100)} % o menos de las demás, con al menos ${VINCULO_MIN_CASOS} pagas con la novedad.`);
  if (cruzan) {
    notas.push(`${plural(cruzan, 'ausencia cargada cruza', 'ausencias cargadas cruzan')} el fin de mes${pagadasDeMas ? ` (${pagadasDeMas} con más liquidado que cargado)` : ''}: se miró lo cargado y lo liquidado en todos los meses que toca, `
      + 'dando por hecho que la cantidad cargada es la de toda la licencia y no la de cada mes. En los paquetes reales que se miraron ninguna novedad cruza de mes: la licencia prolongada se carga en una por mes. Por eso, si el mes cierra exacto y en el total se liquidó de más, sale como aviso y no cuenta como legajo para revisar.');
  }
  if (columnasCompartidas) notas.push('En este paquete hay conceptos que graban en una misma columna del acumulado: la app no los distingue entre sí, y si uno de ellos es una novedad de ausencia lo liquidado puede ser del otro.');
  if (ausDelMes) {
    notas.push(`Tabla de ausentismos de Meta4: ${plural(ausDelMes, 'licencia', 'licencias')} con vigencia en el mes; explican lo liquidado sin novedad cargada sólo si son del mismo tipo `
      + '(una palabra de 5 letras o más del tipo de ausentismo está en el nombre del concepto).');
  }
  if (hayAus && !tiposTabla) notas.push('[FALTA: nombres de los tipos de ausentismo (tipos_ausentismo); sin ellos ningún ausentismo de la tabla explica lo liquidado sin novedad cargada]');
  if (ausSinFin) notas.push('La tabla de ausentismos no trae FEC_FIN: todo ausentismo iniciado antes del fin del mes se toma como abierto, aunque ya haya terminado. [FALTA: FEC_FIN en ausentismos]');
  const fueraDeLegajo = [];
  notaExcluidos();
  notasDeLectura(fueraDeLegajo);
  if (noComparables) notas.push(`${plural(noComparables, 'ausencia cargada no se pudo', 'ausencias cargadas no se pudieron')} comparar (valor ilegible, o concepto que no se guarda en el acumulado): ${noComparables === 1 ? 'sale' : 'salen'} para revisar, no se ${noComparables === 1 ? 'toma' : 'toman'} como liquidada ni como cero.`);
  notas.push('[FALTA: lo que informó el cliente (planilla de ausentismo, formato libre por cliente): acá se cruza sólo lo cargado contra lo liquidado]');

  if (porConfirmar) {
    fueraDeLegajo.push(`${plural(porConfirmar, 'licencia que cruza de mes cierra', 'licencias que cruzan de mes cierran')} en éste y en el total ${porConfirmar === 1 ? 'tiene' : 'tienen'} más liquidado que cargado: puede ser que la cantidad se cargue por mes, o que se haya pagado dos veces, y no se pudo confirmar`);
  }
  const sinComparables = comparados.size === 0;
  if (sinComparables) fueraDeLegajo.push('ninguna ausencia del mes se pudo comparar contra lo liquidado');
  return {
    controlId: 'm4p_ausentismo', period, filas, notas, parametrosCliente,
    ...(fueraDeLegajo.length ? { fueraDeLegajo } : {}),
    ...(sinComparables ? { sinComparables: true } : {}),
    fichas: [
      { label: 'Legajos con ausencias', value: legajos.size, sub: 'cargadas o liquidadas en el mes' },
      { label: 'Cargadas sin liquidar', value: sinLiquidar, tone: sinLiquidar ? 'warn' : undefined },
      { label: 'Liquidadas sin carga', value: sinCarga, tone: sinCarga ? 'warn' : undefined },
      { label: 'Cantidad distinta', value: distintos, sub: `${sinImporte} sin el importe con que se liquida`, tone: distintos || sinImporte ? 'warn' : undefined },
    ],
    legajosAlerta: legajosDeFilas(filas),
    conteos: { evaluados: legajos.size, alertas: conDiferencia, comparados: comparados.size, sinLiquidar, sinCarga, distintos, sinImporte, noComparables,
      cruzanDeMes: cruzan, pagadasDeMas, licenciasPorConfirmar: porConfirmar, novedades: novConceptos.size, dependientes: dependientes.size, pagasHistoria: total },
  };
}

// ── Columnas de la planilla y del CSV ────────────────────────────────────────

const escHtml = (str) => String(str ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const texto = (key, label, band, extra = {}) => ({ key, label, band, cell: f => escHtml(f[key] || '—'), csv: f => f[key] || '', ...extra });
const importe = (key, label, band, extra = {}) => ({ key, label, band, num: true, cell: f => escHtml(fmtNum(f[key])), csv: f => (f[key] === null || f[key] === undefined ? '' : fmtNum(f[key])), ...extra });

/**
 * Las columnas de la planilla. Recibe las tres comunes a todos los controles
 * del paquete (legajo, observación y sugerencia), que arma `columnasDe` de
 * meta4Paquete.js. Misma forma que `COLUMNAS_ENTREGABLES`.
 */
export const COLUMNAS_AUSENTISMO = {
  // Sin TOTAL: hay días y horas en la misma columna.
  m4p_ausentismo: ({ legajo, obs, sug }) => [legajo,
    texto('novedad', 'Novedad de ausencia', 'Ausencia', { close: true }),
    importe('cargado', 'Cargado', 'Cantidad', { total: false, sub: 'días u horas, vigentes en el mes' }),
    importe('liquidado', 'Liquidado', 'Cantidad', { total: false, sub: 'pagas imputadas al mes' }),
    importe('diferencia', 'Diferencia', 'Cantidad', { total: false, close: true }),
    texto('conQue', 'Importes con que se liquida', 'Historia', { sub: 'deducidos del acumulado', close: true }),
    obs, sug],
};
