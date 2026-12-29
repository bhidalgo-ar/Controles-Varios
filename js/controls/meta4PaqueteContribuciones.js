// meta4PaqueteContribuciones.js — Control 08 del paquete de Meta4: contribuciones
//
// La lógica viene de `correr_entregables_v3.py` (carpeta de Migraciones, fuera
// de este repo), versión entregables-8 del 05/12/2026: `c08_contribuciones`,
// `c08_contra_tablas`, `c08_sindical` y sus piezas. Acá está reescrita en JS.
//
// Qué mira (respuesta 1 de Guille del 04/12/2026, anexo de la spec §5: "por
// ahora ART, seguro de vida obligatorio y contribuciones sindicales"):
//
//   1. Cambios. Los porcentajes y los fijos de contribuciones que la base
//      guarda en cada paga (se reconocen por el nombre): el valor general que
//      cambia de un mes al otro, el legajo que cambia el suyo, el legajo nuevo
//      que entra con uno distinto del que tiene al menos el 80 % del resto, y
//      el fijo (ART fija, seguro de vida) que un legajo tenía y ya no tiene.
//   2. Contra los valores cargados en Meta4 (por empresa y por sociedad; el de
//      la empresa gana): ART fija, seguro de vida obligatorio y ART variable.
//      La ART variable se recalcula con la FÓRMULA de cada concepto (su base y
//      su divisor); sin la fórmula, o si tiene condiciones que la app no lee,
//      sobre la remuneración imponible para contribuciones, que es una base
//      supuesta, y se dice.
//   3. Sindical. Cada concepto liquidado cuya fórmula es "base por valor
//      dividido divisor" o "valor fijo" contra el valor del convenio vigente
//      del legajo a la fecha de pago, o el de su sindicato si el paquete trae
//      las tablas por sindicato. Más el aviso de la cuota solidaria: un
//      concepto que por su fórmula no se liquida con la excepción vigente, y
//      se liquidó.
//   4. Seguro de vida obligatorio: legajo liquidado en el mes sin el concepto.
//
// Este archivo NO importa `meta4Paquete.js` (ése lo importa a éste). La cuenta
// recibe el paquete ya armado (`armarPaquete`), el período y las notas de
// contexto, y devuelve `{ filas, notas, conteos, … }` como los demás controles
// del paquete.
//
// Reglas que no se pueden perder:
//   · La unidad es el LEGAJO. Lo que no es de un legajo (un cambio general, las
//     pagas que quedaron sin comparar) va en `fueraDeLegajo` y el control no
//     sale verde.
//   · La comparación es POR PAGA (legajo, fecha de pago e imputación), nunca
//     contra la suma del mes: un porcentaje sumado de dos quincenas no existe,
//     y el legajo con la ART fija dos veces en una paga se ve sólo así.
//   · Lo que el paquete no trae no se completa: la parte que no se puede
//     recalcular se dice ("no corrió" o "no aplica") y el resto corre igual.
//   · Un valor vacío o ilegible de una tabla no es cero: la fila no se usa y se
//     cuenta en una nota.
//   · El control compara lo liquidado contra lo cargado en Meta4. NO valida que
//     lo cargado sea la alícuota del contrato de ART ni el valor del convenio
//     colectivo.
//
// El importe de un concepto en una paga se busca por su columna del acumulado
// (la del catálogo de conceptos) y por número de concepto (filas RC), igual que
// en los controles 09 y 11.

import { columnasFaltantes, fechaPaquete, numPaquete } from '../parsers/meta4PaqueteParser.js';
import { formatAmount as fmtNum } from '../utils/currency.js';

const CONTROL_ID = 'm4p_contribuciones';

/** Dos importes que tienen que ser iguales (un centavo). */
const TOL = 0.01;
/** ART variable sobre base supuesta: un peso (la escala de la tabla se deduce de las pagas). */
const TOL_SUPUESTA = 1;
/** "El resto" = un valor que tienen al menos el 80 % de los legajos. */
export const MODA_MINIMA = 0.8;
/** Hasta cuántos meses atrás se busca el fijo que se sigue liquidando, cuando Meta4 ya tiene cargado otro. */
const MESES_ATRAS = 12;
/** Los legajos que cambian juntos desde un mismo valor anterior son un grupo si llegan al 10 %. */
const GRUPO_MINIMO = 0.1;
/** Con menos personas que éstas, un cambio de porcentaje se muestra con cada legajo. */
const BLOQUE_MINIMO = 5;
/** Cuántos legajos se nombran en la nota de los que ya venían con un valor distinto. */
const MAX_PERSISTENTES = 20;
/** Cuántas filas ilegibles de una tabla se nombran en la nota. */
const MAX_ILEGIBLES = 10;

// Conceptos que se reconocen por el nombre (los mismos patrones del script).
const ALICUOTA_RE = /^\s*%|porcentaje|^porc/i;
const CONTRIB_RE = /patronal|sindic|empleo|anssal|obra soc|jubilac|19032|23660|casfec|art\.? ?44|solid/i;
const ART_RE = /a\.?\s?r\.?\s?t\b/i;
// "Art" y un número es un artículo del convenio o de una ley, no la aseguradora: "Porc remunerac variable Art 35" es un haber.
// "A.R.T.", "ART 27348" (la ley de riesgos del trabajo) y "ART 1,5 %" sí son la aseguradora.
const ARTICULO_RE = /\bart\.?\s*(?:n?[°º]\s*)?\d{1,3}(?!\d|[.,]?\d*\s*%)/gi;
const NOMBRE_CONTRIBUCION_RE = /\bcont(?:r|rib\w*)?\b|(?<!\b(?:con|sin) )\baporte|patronal|sindic|solid/i;
const FIJO_RE = /seguro\s+(de\s+)?vida\s+oblig|^\s*seguro\s+obligatorio\s*$|art\s+fijo|^aporte\s+a\.?r\.?t\.?\s*$/i;
// "Seguro Obligatorio" a secas (AYSA) es el de vida; el nombre va entero para no tomar su precio ni otros seguros.
const SCVO_RE = /seguro\s+(de\s+)?vida\s+oblig|^\s*seguro\s+obligatorio\s*$/i;
// Valores sindicales de la tabla por convenio o por sindicato.
const SINDICAL_RE = /sindic|solidari|contrib|\bcontr\b|gremial|mutual|sepelio|faecys|uecara|inacap|art\.?\s*70/i;
const NO_SINDICAL_RE = /d[ií]a\s+del\s+gremio/i;
// Conceptos sindicales LIQUIDADOS. "contrib" no entra: agarraría todas las de seguridad social.
const SINDICAL_LIQ_RE = /sindic|solidari|\bsolid\b|gremi|mutual|sepelio|faecys|uecara|inacap|aoma|\b(?:f?atsa|uom|apm)\b|\bart\.?\s*(?:44|70)\b/i;
// Con nombre sindical pero que no son un aporte que se liquida (porcentajes, totales, marcas, topes…).
const NO_APORTE_RE = /^\s*%|porcentaje|^\s*porc|^\s*total|^\s*i\.?\s?g\.?\s|marca|^\s*indi|tope|antig|comedor|obra\s+soc|ant\.?\s*empresas|precio\s+base/i;
// En las tablas de valores de Meta4 y en lo liquidado.
const T_ART_FIJA_RE = /valor\s+art\s+fijo/i;
const T_ART_VARIABLE_RE = /aporte\s+patronal\s+a\.r\.t/i;
const T_SCVO_RE = /precio\s+del\s+seguro\s+oblig|^\s*seguro\s+obligatorio\s*$/i;
const R_ART_FIJA_RE = /^\s*aporte\s+a\.?r\.?t\.?\s*$|art\s+fijo/i;
const R_BASE_RE = /remuneraci[oó]n\s+imponible\s+para\s+contrib/i;
const R_ART_VARIABLE_RE = /aporte\s+patronal\s+a\.r\.t|art\s+variable/i;

const FALTA_CONTRATO_ART = '[FALTA: alícuota del contrato de ART por cliente] Este control compara lo liquidado contra lo cargado en Meta4: no valida que lo cargado sea la alícuota del contrato de ART.';

// ── Parámetros por cliente ──────────────────────────────────────────────────

/**
 * Parámetros del cliente que usa el 08, con la misma forma que las entradas de
 * `PARAM_DEFS` (meta4Parametros.js), donde tienen que estar para que la
 * pantalla los edite y viajen en el seed.
 *
 * De dónde sale el valor de un concepto sindical es un criterio deducido de una
 * base real y decidido el 05/12/2026 sin Guille (`PRECEDENCIA_SINDICAL` del
 * script): primero el sindicato del legajo, después su convenio. Queda "a
 * revisar"; el cliente que lo liquida al revés lo prende acá.
 */
export const PARAMETROS_CONTRIBUCIONES = {
  sindical_convenio_antes_que_sindicato: {
    default: false, tipo: 'bool', controles: [CONTROL_ID],
    label: 'El valor sindical se toma primero del convenio y después del sindicato',
    ayuda: 'No (por defecto): el porcentaje o el fijo de un aporte sindical es el del sindicato del legajo y, si su sindicato no tiene uno vigente, el de su convenio. Sí: primero el del convenio. '
      + 'A revisar: el orden por defecto se dedujo de una base y se decidió el 05/12/2026 sin confirmarlo con Guille.',
    aRevisar: true,
  },
};
const PARAM_PRECEDENCIA = 'sindical_convenio_antes_que_sindicato';

// ── Qué necesita el control ─────────────────────────────────────────────────

/** ¿La tabla vino y con sus columnas obligatorias? (Sin filas no hay nada que leer, pero vino.) */
function tablaUsable(p, tabla) {
  const filas = p.tablas?.[tabla];
  if (!Array.isArray(filas)) return false;
  return !filas.length || !columnasFaltantes(tabla, Object.keys(filas[0])).length;
}
const hayValoresMeta4 = (p) => tablaUsable(p, 'val_sociedad') || tablaUsable(p, 'val_empresa');
const hayConvenios = (p) => tablaUsable(p, 'val_convenio') && tablaUsable(p, 'hist_convenios');
const haySindicatos = (p) => tablaUsable(p, 'val_sindicato') && tablaUsable(p, 'hist_sindicato');
/** ¿El nombre es el de un aporte sindical que se liquida? (no un porcentaje, un tope ni un dato de Ganancias). */
const esAporteSindical = (nombre) => SINDICAL_LIQ_RE.test(nombre) && !NO_SINDICAL_RE.test(nombre) && !NO_APORTE_RE.test(nombre);

const cacheSindical = new WeakMap();
/**
 * La parte sindical no aplica si en NINGÚN mes del paquete se liquidó un aporte sindical: sin nada liquidado, las tablas
 * de convenio y de sindicato no agregan nada y no hay que pedirlas. Con uno solo, en cualquier mes, su falta es un
 * faltante de verdad y se sigue diciendo. Devuelve el texto para la pantalla, o null si aplica.
 */
export function sindicalNoAplica(p) {
  if (!cacheSindical.has(p)) {
    const meses = p.mesesConPagos || [];
    const nombres = [...p.conceptos.keys()].filter(id => esAporteSindical(p.nombreConcepto(id).trim()));
    const cols = new Set(nombres.map(id => p.colConcepto(id)).filter(Boolean)), ids = new Set(nombres);
    const liquidado = [...p.todasLasEntradas()].some(t => [...t.cols].some(([c, v]) => v && cols.has(c)))
      || meses.some(mes => p.legajosRc(mes).some(l => p.entradasRc(l, mes).some(t => [...t.concs].some(([id, v]) => v && ids.has(id)))));
    cacheSindical.set(p, liquidado || !meses.length ? null
      : `la parte sindical no aplica: ${meses.length === 1 ? 'en el mes' : `en los ${meses.length} meses`} del paquete no hay ningún aporte sindical liquidado, como pasa con el personal fuera de convenio`);
  }
  return cacheSindical.get(p);
}

/**
 * Lo que `evaluarNecesidades` (meta4Paquete.js) lee para decir si el control
 * puede correr. Obligatorio: el acumulado con pagos del mes y el catálogo de
 * conceptos. Todo lo demás lo mejora sin frenarlo: cada `falta` es la misma
 * condición con la que la cuenta decide qué parte no corre.
 */
export const NECESIDADES_CONTRIBUCIONES = {
  [CONTROL_ID]: {
    tablas: ['acumulado_largo', 'conceptos'], meses: 1, anclas: [], tambienLee: ['val_empresa', 'hist_convenios', 'hist_sindicato'],
    opcionales: [
      { tabla: 'val_sociedad', falta: p => !hayValoresMeta4(p),
        sinElla: 'no compara la ART fija, la ART variable ni el seguro de vida obligatorio contra los valores cargados en Meta4 (faltan val_sociedad y val_empresa): sólo avisa los cambios de un mes al otro' },
      { tabla: 'formulas_vigentes', falta: p => !tablaUsable(p, 'formulas_vigentes') || !p.tablas.formulas_vigentes.length,
        sinElla: 'no tiene la fórmula de cada concepto: la ART variable se calcula sobre una base supuesta y los aportes sindicales no se recalculan' },
      { tabla: 'val_convenio', falta: p => !hayConvenios(p), noAplica: sindicalNoAplica,
        sinElla: 'no recalcula los aportes y contribuciones sindicales contra los valores del convenio de cada legajo (faltan val_convenio o hist_convenios): pedir un paquete nuevo' },
      { tabla: 'val_sindicato', falta: p => !haySindicatos(p), noAplica: sindicalNoAplica,
        sinElla: 'no usa los valores por sindicato (faltan val_sindicato o hist_sindicato): el valor sindical sale sólo del convenio del legajo' },
      { tabla: 'hist_empresas', falta: p => !tablaUsable(p, 'hist_empresas') || !p.tablas.hist_empresas.length,
        sinElla: 'no sabe de qué empresa es cada legajo: de los valores cargados en Meta4 usa sólo los de la sociedad' },
      { tabla: 'acumulado_largo', falta: p => (p.mesesConPagos || []).length < 2,
        sinElla: 'no tiene pagas del mes anterior: no puede ver los cambios de un mes al otro' },
    ],
    pide: [], archivos: [],
  },
};

export const TITULOS_CONTRIBUCIONES = {
  [CONTROL_ID]: 'Contribuciones: ART, seguro de vida y sindicales',
};

// ── Utilitarios ─────────────────────────────────────────────────────────────

const txt = (v) => String(v ?? '').trim();
const plural = (n, uno, muchos) => `${n} ${n === 1 ? uno : muchos}`;
const porNumero = (a, b) => Number(a) - Number(b) || String(a).localeCompare(String(b));
const porLegajo = (a, b) => String(a).localeCompare(String(b), 'es', { numeric: true });
/** Un importe sin el residuo del float, con 6 decimales (la base guarda 4): es lo que se compara. */
const exacto = (v) => Math.round(v * 1e6) / 1e6 || 0;
/** Si lo cargado en Meta4 (la fila de `valorVigente`, o null si no hay) es ese valor. Sin valor cargado, no. */
const esValor = (t, v) => !!t && Math.abs(exacto(t.valor - v)) <= TOL;
/** Redondeo a centavos para mostrar. */
const centavos = (v) => {
  const s = v < 0 ? -1 : 1;
  return (s * Math.round(Number((Math.abs(v) * 100).toPrecision(12)))) / 100 || 0;
};
/**
 * Redondeo a centavos del importe esperado, como lo hace el script
 * (`Decimal.quantize`): el medio centavo justo va al centavo par.
 */
export function aCentavosPar(v) {
  const x = Number((Math.abs(v) * 100).toPrecision(15));
  const piso = Math.floor(x);
  const n = Math.abs(x - piso - 0.5) < 1e-6 ? (piso % 2 === 0 ? piso : piso + 1) : Math.round(x);
  return ((v < 0 ? -1 : 1) * n) / 100 || 0;
}
const pesos = (v) => fmtNum(centavos(v));
/** Un porcentaje o un valor de tabla sin ceros de más y con coma: 2,5. */
const porc = (v) => String(exacto(v)).replace('.', ',');
const mesMas = (period, k) => {
  const [a, m] = period.split('-').map(Number);
  const d = new Date(Date.UTC(a, m - 1 + k, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};
const ultimoDia = (period) => {
  const [a, m] = period.split('-').map(Number);
  return `${period}-${String(new Date(Date.UTC(a, m, 0)).getUTCDate()).padStart(2, '0')}`;
};
/** Número de concepto como lo escribe el catálogo ('0622', '622.0' → '622'), o null si no es un número. */
function idConcepto(v) {
  const s = txt(v);
  return /^-?\d+(\.\d+)?$/.test(s) ? String(Math.trunc(Number(s))) : null;
}
/** El primero de los máximos (como `max` de Python). */
function maxPrimero(xs, clave) {
  let mejor = null, k = null;
  for (const x of xs) {
    const kx = clave(x);
    if (mejor === null || kx > k) { mejor = x; k = kx; }
  }
  return mejor;
}
/** El valor más repetido (el primero, si hay empate) y qué parte de los legajos lo tiene. */
function moda(porLeg) {
  if (!porLeg || !porLeg.size) return { valor: null, parte: 0 };
  const cuenta = new Map();
  for (const v of porLeg.values()) cuenta.set(v, (cuenta.get(v) || 0) + 1);
  const [valor, n] = maxPrimero(cuenta.entries(), x => x[1]);
  return { valor, parte: n / porLeg.size };
}
/**
 * ¿El porcentaje es de una contribución? Por su nombre; el que sólo dice un artículo, si el nombre dice que es una contribución
 * ("Porc. Cont. ART 3") o si lo usa la fórmula de una (`deContribucion`). Si no, 'articulo': no se mira y se dice en una nota.
 */
export function tipoDePorcentaje(nombre, deContribucion = () => false) {
  if (!ALICUOTA_RE.test(nombre) || /reduc/i.test(nombre)) return null;
  if (CONTRIB_RE.test(nombre) || ART_RE.test(nombre.replace(ARTICULO_RE, ' '))) return 'alicuota';
  if (!ART_RE.test(nombre)) return null;
  return NOMBRE_CONTRIBUCION_RE.test(nombre) || deContribucion() ? 'alicuota' : 'articulo';
}
const agregar = (mapa, k, v) => { if (!mapa.has(k)) mapa.set(k, []); mapa.get(k).push(v); };
const sumarSet = (mapa, k, v) => { if (!mapa.has(k)) mapa.set(k, new Set()); mapa.get(k).add(v); };
const sumar = (xs) => exacto(xs.reduce((s, y) => s + y, 0));
/** Otras pagas del mes del legajo con la misma fecha de pago y otra imputación (un retroactivo) que no liquidan ninguno de `ids`. */
const hermanas = (b, k, ids) => b.pm.filter(y => y !== k && y.leg === k.leg && y.pago === k.pago && y.imput !== k.imput && !b.suma(y, ids));

/** Pagas anteriores del mes del legajo que no llevaron ninguna ART variable (`idsArt`), tampoco por otro concepto. */
const anterioresDelMes = (b, k, idsArt) => b.pm.filter(y => y.leg === k.leg && y.pago < k.pago && !b.suma(y, idsArt));

/**
 * Las pagas sin ART propia que hay que sumar a la base de `k` para que cierre, o null: primero las del mismo día
 * (retroactivo) y, si no alcanza, también las anteriores del mes. Todo o nada: no se busca qué combinación cierra. Una
 * paga entra en la base de una sola (`tomadas`).
 */
function queCierran(b, k, ids, idsArt, tomadas, baseDe, cierra) {
  // Las que no tienen base no aportan nada: nombrarlas en la nota diría que explican la diferencia.
  const libres = (xs) => xs.filter(y => !tomadas.has(y) && baseDe(y));
  const mismoDia = libres(hermanas(b, k, ids)), antes = libres(anterioresDelMes(b, k, idsArt));
  for (const otras of [mismoDia, antes.length ? [...antes, ...mismoDia] : []]) {
    const extra = sumar(otras.map(baseDe));
    if (extra && cierra(extra)) {
      for (const y of otras) tomadas.add(y);
      return { otras, delMes: otras !== mismoDia };
    }
  }
  return null;
}
/** Qué pagas cierran juntas, para la nota: el legajo, la fecha de la paga con ART y las de las que no la llevaron. */
const conQueCierra = (k, otras) => `legajo ${k.leg}: la del ${k.pago} con ${otras.length === 1 ? 'la' : 'las'} del ${[...new Set(otras.map(y => y.pago))].join(' y ')}`;
const notaDelMes = (xs) => `${plural(xs.length, 'paga cierra', 'pagas cierran')} sumando a la base la de otra paga del mes que no llevó ART propia (${xs.slice(0, MAX_PERSISTENTES).join('; ')}${xs.length > MAX_PERSISTENTES ? ` y ${xs.length - MAX_PERSISTENTES} más` : ''})`;

// ── Las pagas del paquete, por concepto ─────────────────────────────────────

/**
 * Las pagas con pago desde dos meses antes del controlado, una por legajo,
 * fecha de pago e imputación (si vino partida en dos tipos de pago, se suman),
 * con el importe de cada concepto: el de su columna del acumulado más lo
 * guardado por número de concepto. Es el `P` de la clase `Base` del script.
 */
function armarBase(p, period) {
  const desde = mesMas(period, -2);
  const colCache = new Map();
  const colDe = (id) => {
    if (!colCache.has(id)) colCache.set(id, p.colConcepto(id));
    return colCache.get(id);
  };
  const idsDeCol = new Map();          // columna → [conceptos del catálogo que graban ahí]
  for (const id of p.conceptos.keys()) {
    if (!/^-?\d+$/.test(id)) continue;
    const col = colDe(id);
    if (col) agregar(idsDeCol, col, id);
  }
  const porClave = new Map();
  const paga = (leg, pago, imputCruda) => {
    const imput = imputCruda || pago;
    const k = `${leg}|${pago}|${imput}`;
    if (!porClave.has(k)) porClave.set(k, { leg, pago, imput, cols: new Map(), concs: new Map(), vals: null });
    return porClave.get(k);
  };
  const meses = new Set([desde, mesMas(period, -1), period]);
  for (const t of p.todasLasEntradas()) {
    const mes = t.pago.slice(0, 7);
    if (mes < desde) continue;
    meses.add(mes);
    const cols = paga(t.leg, t.pago, t.imput).cols;
    for (const [c, v] of t.cols) cols.set(c, (cols.get(c) || 0) + v);
  }
  for (const mes of meses) {
    for (const leg of p.legajosRc(mes)) {
      for (const t of p.entradasRc(leg, mes)) {
        const concs = paga(leg, t.pago, t.imput).concs;
        for (const [c, v] of t.concs) concs.set(c, (concs.get(c) || 0) + v);
      }
    }
  }
  const pagas = [...porClave.values()];
  /** Concepto → importe de la paga (todos los conceptos que la paga trae, también los que valen cero). */
  const valores = (k) => {
    if (!k.vals) {
      k.vals = new Map();
      for (const [col, v] of k.cols) for (const id of idsDeCol.get(col) || []) k.vals.set(id, exacto(v + (k.concs.get(id) || 0)));
      for (const [id, v] of k.concs) if (!k.vals.has(id)) k.vals.set(id, exacto(v));
    }
    return k.vals;
  };
  /** Importe del concepto en la paga, o null si la paga no lo tiene. */
  const val = (k, id) => { const v = valores(k).get(id); return v === undefined ? null : v; };
  /**
   * Suma de varios conceptos en la paga. Si dos graban en la misma columna, la
   * columna se cuenta una sola vez (el acumulado se guarda sumado por columna).
   */
  const suma = (k, ids) => {
    let s = 0;
    const vistas = new Set();
    for (const id of ids) {
      const col = colDe(id);
      if (col && k.cols.has(col) && !vistas.has(col)) { vistas.add(col); s += k.cols.get(col); }
      s += k.concs.get(id) || 0;
    }
    return exacto(s);
  };
  /**
   * Todo lo pagado al legajo por esos conceptos e imputado al mismo mes que `k`, hasta el fin del mes controlado: un
   * ajuste paga sólo lo que falta. Se busca desde el mes imputado, que puede ser anterior a los que mira el control.
   */
  const imputadoAlMes = (k, ids) => {
    const cols = new Set(ids.map(colDe).filter(Boolean));
    const imput = k.imput.slice(0, 7);
    const delMes = (t) => (t.imput || t.pago).slice(0, 7) === imput;
    let s = 0;
    for (let mes = imput < period ? imput : period; mes <= period; mes = mesMas(mes, 1)) {
      for (const t of p.entradas(k.leg, mes)) if (delMes(t)) for (const c of cols) s += t.cols.get(c) || 0;
      for (const t of p.entradasRc(k.leg, mes)) if (delMes(t)) for (const id of ids) s += t.concs.get(id) || 0;
    }
    return exacto(s);
  };
  const orden = (a, b) => porLegajo(a.leg, b.leg) || a.pago.localeCompare(b.pago) || a.imput.localeCompare(b.imput);
  const pm = pagas.filter(k => k.pago.slice(0, 7) === period).sort(orden);
  const nomRl = new Map();             // concepto presente en alguna paga del mes → nombre
  const liquidadoEnMes = new Set();    // con importe distinto de cero en alguna paga del mes
  for (const k of pm) {
    for (const [id, v] of valores(k)) {
      if (!nomRl.has(id)) nomRl.set(id, p.nombreConcepto(id).trim());
      if (v) liquidadoEnMes.add(id);
    }
  }
  return {
    pagas, pm, val, suma, valores, imputadoAlMes, nomRl, liquidadoEnMes, period,
    fin: ultimoDia(period),
    nombre: (id) => p.nombreConcepto(id).trim(),
    /** ¿El concepto se guarda en el acumulado? (para saber si "no aparece" quiere decir "vale 0") */
    conColumna: (id) => !!colDe(id) || p.conceptosRc.has(id),
    liquidados: new Set(pm.map(k => k.leg)),
    /** Base de una fórmula en la paga: la suma, con su signo, de los conceptos que dice la fórmula. */
    baseFormula: (k, sumandos) => exacto(sumandos.reduce((s, [signo, cod]) => s + signo * (val(k, cod) || 0), 0)),
  };
}

// ── Fórmulas vigentes ───────────────────────────────────────────────────────

const BASE_RE = /^[ \t]*base[ \t]*=[ \t]*((?:[+-]?[ \t]*[#@]\d+[ \t]*)+)$/gim;
const VALOR_CONCEPTO_RE = /^[ \t]*valor[ \t]*=[ \t]*(?:base[ \t]*\*[ \t]*[#@](\d+)|[#@](\d+)[ \t]*\*[ \t]*base)[ \t]*\/[ \t]*(\d+)[ \t]*$/gim;
const VALOR_VARIABLE_RE = /^[ \t]*valor[ \t]*=[ \t]*(?:base[ \t]*\*[ \t]*([a-z_]\w*)|([a-z_]\w*)[ \t]*\*[ \t]*base)[ \t]*\/[ \t]*(\d+)[ \t]*$/gim;
const VALOR_NUMERO_RE = /^[ \t]*valor[ \t]*=[ \t]*(?:base[ \t]*\*[ \t]*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)[ \t]*\*[ \t]*base)[ \t]*\/[ \t]*(\d+)[ \t]*$/gim;
const VALOR_LINEA_RE = /^[ \t]*valor[ \t]*=/gim;
const VALOR_FIJO_RE = /^[ \t]*valor[ \t]*=[ \t]*[#@](\d+)[ \t]*$/gim;
const ACABA_DIRECTO_RE = /acaba[ \t]*\([ \t]*[#@](\d+)[ \t]*\*[ \t]*[#@](\d+)[ \t]*\/[ \t]*(\d+)[ \t]*\)/gi;
const ACABA_SUMA_RE = /acaba[ \t]*\([ \t]*((?:[#@]\d+[ \t]*\+[ \t]*)+[#@]\d+)[ \t]*\)/gi;
/** "valor = @6093 + @6094 + @6095": un total de otros conceptos (TIM, 8852 Total ART Variable), no un cálculo con base. */
const VALOR_SUMA_RE = /^[ \t]*valor[ \t]*=[ \t]*((?:[#@]\d+[ \t]*\+[ \t]*)+[#@]\d+)[ \t]*$/gim;
const VALOR_USA_RE = /valor[ \t]*=[ \t]*(?:base[ \t]*\*[ \t]*[#@](\d+)|[#@](\d+)[ \t]*\*[ \t]*base)[ \t]*\//gi;
const ACABA_RE = /acaba[ \t]*\(((?:[^()\n]|\([^()\n]*\))*)\)/gi;
/** Dónde sale o se asigna el resultado, esté como esté escrito ("si … entonces valor = …"). */
const SALIDA_RE = /\bacaba\b|\bvalor[ \t]*=(?!=)/gi;
/** Uno o más conceptos sumados y nada más: "#6093", "@6093 + @6094". */
const SOLO_CONCEPTOS_RE = /^[ \t]*[#@]\d+(?:[ \t]*\+[ \t]*[#@]\d+)*[ \t]*$/;
const todas = (re, texto) => [...texto.matchAll(re)];
const num = (digitos) => String(Number(digitos));
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Texto de la fórmula vigente de cada concepto, sin los comentarios ('…). */
function textosDeFormulas(p) {
  const out = new Map();
  if (!tablaUsable(p, 'formulas_vigentes')) return out;
  for (const r of p.tablas.formulas_vigentes) {
    const id = idConcepto(r.ID_CONCEPTO);
    if (id === null) continue;
    out.set(id, `${out.get(id) || ''} ${String(r.LONG_INFO ?? '')}`);
  }
  for (const [id, t] of out) out.set(id, t.replace(/\r\n?/g, '\n').replace(/'[^\n]*/g, ' '));
  return out;
}

/**
 * Los conceptos que la fórmula repite o suma sin hacer otra cuenta ("ACABA(#6093)",
 * "valor = @6093 + @6094"), un grupo por cada resultado posible (uno por rama de un "si");
 * vacío si hace cualquier otra cosa o si hay una parte de la fórmula que no se pudo leer entera.
 */
function conceptosQueRepite(texto) {
  const leidas = [...todas(/^[ \t]*valor[ \t]*=(.*)$/gim, texto), ...todas(ACABA_RE, texto)].map(m => m[1]);
  if (leidas.length !== todas(SALIDA_RE, texto).length || /\bresultado[ \t]*=(?!=)/i.test(texto)) return [];
  const salidas = leidas.filter(s => !/^\s*(?:0|valor|redoncent[ \t]*\([ \t]*(?:resultado|valor)[ \t]*\))\s*$/i.test(s));
  if (!salidas.length || !salidas.every(s => SOLO_CONCEPTOS_RE.test(s))) return [];
  return salidas.map(s => [...new Set(todas(/[#@](\d+)/g, s).map(m => num(m[1])))]);
}

/**
 * Si en la fórmula la variable se asigna una sola vez y es un concepto pelado
 * ("porc = @634"), devuelve ese concepto; si no, null.
 */
function conceptoDeVariable(texto, variable) {
  if (['base', 'valor'].includes(variable.toLowerCase())) return null;
  const asignaciones = todas(new RegExp(`(?<![\\w#@])${escRe(variable)}[ \\t]*=(?!=)[ \\t]*([^\\n]*)`, 'gi'), texto);
  if (asignaciones.length !== 1) return null;
  const m = asignaciones[0][1].trim().match(/^[#@](\d+)$/);
  return m ? num(m[1]) : null;
}

const baseTxt = (sumandos) => sumandos.map(([s, cod], n) => `${s < 0 ? '-' : n ? '+' : ''}${cod}`).join('');
const MAX_RAMAS = 6;
const SALTOS_DE_ESCALA = [10, 100, 1 / 10, 1 / 100], MARGEN_ESCALA = 0.05;   // 0,72 que pasa a 7,23
/** Conceptos sumados o restados, y lo que cada uno ya tenía acumulado en el mes ("- leeacumnum(4500)"). */
const SUMA_PURA_RE = /^(?:[ \t]*[+-]?[ \t]*(?:[#@]\d+|leeacumnum[ \t]*\([ \t]*\d+[ \t]*\)))+[ \t]*$/i;
const TERMINO_RE = /([+-]?)[ \t]*(leeacumnum[ \t]*\([ \t]*|[#@])(\d+)/gi;
const terminosDe = (base) => todas(TERMINO_RE, base).map(m => [m[1] === '-' ? -1 : 1, num(m[3]), /^l/i.test(m[2])]);

/**
 * "#4500 - leeacumnum(4500)" es lo de esta paga: el valor del mes menos lo que ya se había liquidado, que es lo que
 * guarda el acumulado de cada paga. Si lo acumulado no se resta entero y del mismo concepto, la base es otra: null.
 */
function sinLoAcumulado(terminos) {
  const acum = new Map(), propio = new Map();
  for (const [signo, cod, esAcum] of terminos) { const m = esAcum ? acum : propio; m.set(cod, (m.get(cod) || 0) + signo); }
  for (const [cod, n] of acum) if (n !== -(propio.get(cod) || 0)) return null;
  return terminos.filter(x => !x[2]).map(([signo, cod]) => [signo, cod]);
}

/**
 * Las bases posibles de una fórmula ("ramas"), leyendo cada asignación a la base en orden. Una asignación fuera de
 * un "si" reemplaza a las anteriores; una dentro de un "si" (o de su "si no") es una base más, porque el paquete no
 * dice qué condición cumple cada legajo. "base = base + #x" suma a la base que venía. Una rama con términos que no
 * son conceptos ("#5811 + HAB_C_AP.TOT_NOREM") queda como null: existe, pero el control no la puede calcular.
 *   Sportline 6093: "base = A" y "si #221 = "0045" entonces base = B"  → [A, B]
 *   TIM 6093: "si #920 <> 0 entonces base = A si no base = 5811 + TOT_NOREM fin si" → [A, null]
 *   TIM 8527: "base = A" y "base = base + #3500 + #3501"               → [A+3500+3501]
 *   Lowsedo 6093: "base = #5811 + #4500 - leeacumnum(4500)"            → [5811+4500], lo de cada paga
 */
export function ramasDeBase(texto) {
  let ramas = [];
  let prof = 0;
  for (const cruda of texto.split('\n')) {
    let linea = cruda.trim();
    if (!linea) continue;
    if (/^fin[ \t]*si\b/i.test(linea)) { prof = Math.max(0, prof - 1); continue; }
    if (/^(?:si[ \t]+no|sino)\b/i.test(linea)) {
      linea = linea.replace(/^(?:si[ \t]+no|sino)\b/i, '').trim();
      const m = linea.match(/^si\b.*?\bentonces\b(.*)$/i);
      if (m) linea = m[1].trim();
    } else if (/^si\b/i.test(linea)) {
      prof++;
      const m = linea.match(/\bentonces\b(.*)$/i);
      linea = m ? m[1].trim() : '';
    }
    const m = linea.match(/^base[ \t]*=(?!=)[ \t]*(.*)$/i);
    if (!m) continue;
    let rhs = m[1].trim();
    const acumula = /^base\b[ \t]*[+-]/i.test(rhs);
    if (acumula) rhs = rhs.replace(/^base\b/i, '');
    const pura = SUMA_PURA_RE.test(rhs) ? terminosDe(rhs) : null;
    if (acumula) {
      const extendidas = (ramas.length ? ramas : [[]]).map(r => (r && pura ? [...r, ...pura] : null));
      ramas = prof ? [...ramas, ...extendidas] : extendidas;
    } else ramas = prof ? [...ramas, pura] : [pura];
  }
  const vistas = new Set();
  ramas = ramas.map(r => r && sinLoAcumulado(r)).filter(r => { const k = r ? baseTxt(r) : '?'; if (vistas.has(k)) return false; vistas.add(k); return true; });
  return ramas.length > MAX_RAMAS ? [null] : ramas;
}

/** Texto de las ramas de una base para las notas: "5811+4500 o 5811+4503". */
const ramasTxt = (ramas) => ramas.map(r => (r ? baseTxt(r) : 'otra con términos que no son conceptos')).join(' o ');

/**
 * La cuenta de una paga contra las ramas de la base: la rama que cierra, o la más cercana. `sinCalcular` es que no
 * cierra con ninguna rama calculable y hay una que no se puede calcular: puede ser esa, así que no se afirma nada.
 */
function porRamas(b, k, ramas, imp, esperadoDe) {
  let mejor = null;
  for (const r of ramas) {
    if (!r) continue;
    const bs = b.baseFormula(k, r);
    const esperado = esperadoDe(bs);
    const dif = exacto(imp - esperado);
    if (!mejor || Math.abs(dif) < Math.abs(mejor.dif)) mejor = { bs, esperado, dif, base: baseTxt(r), sumandos: r };
    if (Math.abs(dif) <= TOL) break;
  }
  return { ...mejor, sinCalcular: Math.abs(mejor.dif) > TOL && ramas.some(r => !r) };
}

/** Lo que se puede leer de la forma de una fórmula, una vez por concepto. */
function formaDeFormula(texto) {
  const bases = todas(BASE_RE, texto).map(m => m[1]);
  let valor = todas(VALOR_CONCEPTO_RE, texto).map(m => [num(m[1] || m[2]), Number(m[3])]);
  const porVariable = todas(VALOR_VARIABLE_RE, texto).map(m => [conceptoDeVariable(texto, m[1] || m[2]), Number(m[3])]);
  // El porcentaje pasado por una variable vale sólo si no hay una línea con el concepto directo.
  if (!valor.length) valor = porVariable.filter(x => x[0] !== null);
  const resultados = conceptosQueRepite(texto);
  const usados = new Set([...todas(VALOR_USA_RE, texto).map(m => num(m[1] || m[2])), ...porVariable.map(x => x[0]).filter(x => x !== null)]);
  return {
    bases, valor,
    lineasValor: todas(VALOR_LINEA_RE, texto).length,
    asignacionesValor: todas(/valor[ \t]*=(?!=)/gi, texto).length,
    /** Las bases posibles de la fórmula, una por rama (ver ramasDeBase). */
    ramas: ramasDeBase(texto),
    /** "acaba(valor - acum)": la paga liquida la diferencia contra lo ya pagado del mes (INACAP de TIM). */
    restaAcum: /acaba[ \t]*\([ \t]*valor[ \t]*-[ \t]*[a-z_]/i.test(texto),
    /** La fórmula es sólo la suma de otros conceptos (un total). */
    esTotal: todas(VALOR_SUMA_RE, texto).length === 1 && todas(VALOR_LINEA_RE, texto).length === 1,
    resultados, repite: [...new Set(resultados.flat())],
    directo: todas(ACABA_DIRECTO_RE, texto).map(m => [num(m[1]), num(m[2]), Number(m[3])]),
    fijo: todas(VALOR_FIJO_RE, texto).map(m => num(m[1])),
    numero: todas(VALOR_NUMERO_RE, texto).map(m => [Number(m[1] || m[2]), Number(m[3])]),
    suma: todas(ACABA_SUMA_RE, texto).map(m => m[1]),
    lineaBaseOValor: /^[ \t]*(?:valor|base)[ \t]*=/im.test(texto),
    /** Concepto que la fórmula multiplica por la base en su línea "valor = …", si es uno solo. */
    valorQueUsa: usados.size === 1 ? [...usados][0] : null,
  };
}

function armarFormulas(p) {
  const textos = textosDeFormulas(p);
  const formas = new Map([...textos].map(([id, t]) => [id, formaDeFormula(t)]));
  /**
   * Conceptos cuya fórmula es "base = suma de conceptos" y "valor = base *
   * porcentaje / divisor", con el porcentaje en uno de los conceptos dados (el
   * de la tabla). También el porcentaje pasado por una variable y la cuenta
   * escrita directo en el acaba. Con `fijos`, además "valor = concepto de la
   * tabla" (sumandos null, divisor 1). Una fórmula más compleja queda afuera:
   * no se adivina su base.
   */
  const sobre = (porcentajes, fijos = false) => {
    const out = new Map();
    for (const [idc, f] of formas) {
      if (!f.bases.length && !f.valor.length && !f.lineasValor && f.directo.length === 1 && f.directo[0][2]) {
        const [c1, c2, divisor] = f.directo[0];
        if (porcentajes.has(c1) !== porcentajes.has(c2)) {
          out.set(idc, { sumandos: [[1, porcentajes.has(c1) ? c2 : c1]], ramas: [[[1, porcentajes.has(c1) ? c2 : c1]]], pct: porcentajes.has(c1) ? c1 : c2, divisor });
          continue;
        }
      }
      if (fijos && !f.bases.length && !f.valor.length) {
        if (f.fijo.length === 1 && porcentajes.has(f.fijo[0]) && f.lineasValor === 1) out.set(idc, { sumandos: null, ramas: null, pct: f.fijo[0], divisor: 1, restaAcum: f.restaAcum });
        continue;
      }
      if (!f.ramas.some(Boolean) || f.valor.length !== 1 || !porcentajes.has(f.valor[0][0]) || !f.valor[0][1]) continue;
      out.set(idc, { sumandos: f.ramas.find(Boolean), ramas: f.ramas, pct: f.valor[0][0], divisor: f.valor[0][1] });
    }
    return out;
  };
  /** Conceptos con el porcentaje escrito como número en la fórmula ("valor = 2 * base / 100"). */
  const conNumero = () => {
    const out = new Map();
    for (const [idc, f] of formas) {
      if (!f.ramas.some(Boolean) || f.numero.length !== 1 || !f.numero[0][1] || f.asignacionesValor !== 1) continue;
      out.set(idc, { sumandos: f.ramas.find(Boolean), ramas: f.ramas, pct: f.numero[0][0], divisor: f.numero[0][1] });
    }
    return out;
  };
  return { textos, formas, sobre, conNumero };
}

// ── Valores cargados en Meta4 ───────────────────────────────────────────────

/**
 * Filas de una tabla de valores de Meta4, por concepto: `{ nivel, id, desde,
 * hasta, valor, nombre }`. Una fila con el concepto o el valor vacío o ilegible
 * no se usa (no es un cero) y queda anotada en `ilegibles`.
 */
function leerValores(p, b, tabla, col, nivel, out, ilegibles) {
  if (!tablaUsable(p, tabla)) return;
  for (const r of p.tablas[tabla]) {
    const i = idConcepto(r.ID_CONCEPTO);
    const v = numPaquete(r.VALOR);
    if (i === null || v === null) {
      ilegibles.push({ concepto: txt(r.ID_CONCEPTO) || '?', id: txt(r[col]) || '?', dice: txt(r.VALOR), tabla });
      continue;
    }
    agregar(out, i, { nivel, id: txt(r[col]), desde: fechaPaquete(r.FEC_INICIO), hasta: fechaPaquete(r.FEC_FIN), valor: exacto(v), nombre: txt(r.NOMBRE_LARGO) || b.nombre(i) });
  }
}

/** legajo → [{ desde, hasta, id, sociedad }] de una historia por legajo (convenio o sindicato). */
function leerHistoria(p, tabla, col) {
  const out = new Map();
  if (!tablaUsable(p, tabla)) return out;
  for (const r of p.tablas[tabla]) {
    agregar(out, p.keyFn(r.ID_EMPLEADO), { desde: fechaPaquete(r.FEC_INICIO), hasta: fechaPaquete(r.FEC_FIN), id: txt(r[col]), sociedad: txt(r.ID_SOCIEDAD) || null });
  }
  return out;
}

/**
 * Empresa y sociedad del legajo a una fecha: la fila vigente de su historia de
 * empresas, o la última que empezó si ninguna está vigente (la final que se
 * paga después de la baja). Si la historia no trae la sociedad se usa la del
 * acumulado del legajo.
 */
function empresaAFecha(p, leg, f) {
  const hist = p.histEmp.get(leg) || [];
  if (!hist.length) return { empresa: null, sociedad: p.sociedad.get(leg) || null };
  const vig = hist.filter(x => (!x.inicio || x.inicio <= f) && (!x.fin || x.fin >= f));
  const x = vig[0] || maxPrimero(hist, y => y.inicio || '');
  return { empresa: x.empresa, sociedad: x.sociedad || p.sociedad.get(leg) || null };
}

/**
 * Fila de la tabla que vale para la fecha: primero la de la empresa del legajo,
 * después la de su sociedad (sin la sociedad del legajo, la que más filas tiene
 * de ese concepto). Si ninguna fila está vigente a la fecha vale la que empieza
 * en el mismo mes (hay tablas con filas de un solo día). Con `convenio` o
 * `sindicato` se miran sólo las filas de ese convenio o de ese sindicato.
 */
function valorVigente(filas, { empresa = null, sociedad = null, convenio = null, sindicato = null }, f) {
  let niveles;
  if (sindicato !== null) niveles = [filas.filter(x => x.nivel === 'sindicato' && x.id === sindicato)];
  else if (convenio !== null) niveles = [filas.filter(x => x.nivel === 'convenio' && x.id === convenio)];
  else {
    let soc = sociedad;
    if (soc === null) {
      const cuenta = new Map();
      for (const x of filas) if (x.nivel === 'sociedad') cuenta.set(x.id, (cuenta.get(x.id) || 0) + 1);
      soc = cuenta.size ? maxPrimero(cuenta.entries(), x => x[1])[0] : null;
    }
    niveles = [filas.filter(x => x.nivel === 'empresa' && x.id === empresa), filas.filter(x => x.nivel === 'sociedad' && x.id === soc)];
  }
  const enFecha = [
    x => (!x.desde || x.desde <= f) && (!x.hasta || x.hasta >= f),
    x => !!x.desde && x.desde.slice(0, 7) === f.slice(0, 7),
  ];
  for (const cumple of enFecha) {
    for (const nivel of niveles) {
      const vig = nivel.filter(cumple);
      if (vig.length) return maxPrimero(vig, x => x.desde || '');
    }
  }
  return null;
}
const estaVigente = (t, f) => (!t.desde || t.desde <= f) && (!t.hasta || t.hasta >= f);

/**
 * Convenio (o sindicato) del legajo a la fecha, y si está vigente. Si ninguno
 * está vigente vale el último que empezó antes: es la baja que se paga después
 * del egreso. Con dos vigentes, el que empezó último.
 */
function convenioAFecha(hist, f, sociedad) {
  let hs = (hist || []).filter(x => !x.desde || x.desde <= f);
  if (sociedad && hs.some(x => x.sociedad === sociedad)) hs = hs.filter(x => x.sociedad === sociedad);
  const vig = hs.filter(x => !x.hasta || x.hasta >= f);
  if (!vig.length && !hs.length) return { id: null, vigente: false, hasta: null };
  const { id, hasta } = maxPrimero(vig.length ? vig : hs, x => x.desde || '');
  return { id, vigente: vig.length > 0, hasta };
}

const deTabla = (t) => `del ${t.nivel} ${t.id}`;
const NIVEL_TXT = { empresa: 'empresa', sociedad: 'sociedad', convenio: 'convenio', sindicato: 'sindicato' };
/** Si le falta a casi todos es que el reporte de Axton no lo trae, y no una falla de cada legajo (D-201). */
export const faltaEnElReporte = (faltan, total) => faltan > 1 && faltan / total >= MODA_MINIMA;

const origenTxt = (t) => `${NIVEL_TXT[t.nivel]} ${t.id}, desde ${t.desde || 'sin fecha'}`;

// ── El control ──────────────────────────────────────────────────────────────

/**
 * 08: contribuciones. Devuelve una fila por hallazgo (no una por comparación:
 * serían miles): con legajo, las que cuentan para el semáforo; sin legajo
 * (`quien`), los cambios generales y lo que quedó sin comparar, que además van
 * en `fueraDeLegajo` cuando hay que revisarlos.
 *
 * `partes` dice, por cada parte del control, si corrió, si no aplica al cliente
 * (no lo liquida) o si no corrió (falta la tabla), con el motivo.
 * `sinComparables: true` cuando ningún legajo se pudo comparar.
 *
 * Con `axton`, si a casi toda la nómina le falta el seguro de vida obligatorio sale un aviso y no una alerta por
 * legajo: el Tabulado de Axton trae las contribuciones sólo si el diseño las incluye (D-201).
 */
export function calcularContribuciones(p, period, notasBase = [], { axton = false } = {}) {
  const parametrosCliente = [];
  const b = armarBase(p, period);
  const pa = mesMas(period, -1);
  const notas = [...notasBase];
  const filas = [];
  const fueraDeLegajo = [];
  const claves = new Set();
  const partes = [];
  const parte = (id, nombre, estado, detalle) => partes.push({ parte: id, nombre, estado, detalle });

  /**
   * Un hallazgo. `tipo`: 'revisar' (cuenta), 'real' (cuenta, probablemente
   * real) o 'explicado' (aviso: no cuenta). Sin legajo va con `quien`. Con
   * `clave`, uno solo por clave.
   */
  const h = (leg, tipo, obs, extra = {}) => {
    if (extra.clave) { if (claves.has(extra.clave)) return null; claves.add(extra.clave); }
    const fila = {
      legajo: leg ?? '', parte: extra.parte || '', concepto: extra.concepto || '', pago: extra.pago || '',
      liquidado: extra.liquidado ?? null, esperado: extra.esperado ?? null,
      diferencia: extra.diferencia === undefined || extra.diferencia === null ? null : centavos(extra.diferencia),
      alerta: tipo !== 'explicado', sugerencia: tipo === 'revisar' ? (extra.sugerencia || null) : tipo, obs,
      ...(leg === null || leg === undefined ? { quien: extra.quien || 'Todos los legajos' } : {}),
      ...(tipo === 'explicado' ? { aviso: true } : {}),
    };
    filas.push(fila);
    return fila;
  };
  const conNombre = (id) => `${b.nombre(id) || 'concepto sin nombre'} (${id})`;

  // ── 1. Valor de cada porcentaje o fijo por legajo y mes de imputación: el de
  //       la última paga del mes con valor.
  const valMes = new Map();              // 'concepto|mes' → Map(legajo → valor)
  const tipoDe = new Map();              // concepto → 'alicuota' | 'fijo' | 'articulo' (no se mira) | null
  let textos = null;
  const usadoEnContribucion = (i) => {
    textos ||= textosDeFormulas(p);
    const lo = new RegExp(`[#@]${i}(?!\\d)`);
    return [...textos].some(([id, t]) => id !== i && lo.test(t) && (NOMBRE_CONTRIBUCION_RE.test(b.nombre(id)) || ART_RE.test(b.nombre(id).replace(ARTICULO_RE, ' '))));
  };
  const enPartes = new Map();            // 'concepto|mes|legajo' → { imput, suma, porImput }: todo lo imputado al mes, y por fecha de imputación
  const alCierre = new Set();            // 'concepto|mes|legajo' del mes anterior pagado antes de que cerrara
  const conPaga = new Set();             // legajos con pagas imputadas al mes
  let hayMesAnterior = false;
  for (const k of [...b.pagas].sort((x, y) => x.pago.localeCompare(y.pago) || x.imput.localeCompare(y.imput) || porLegajo(x.leg, y.leg))) {
    const mes = k.imput.slice(0, 7);
    if (mes !== period && mes !== pa) continue;
    // Un paquete más nuevo trae ajustes de este mes pagados después: todavía no existían al cerrar el mes.
    if (k.pago.slice(0, 7) > period) continue;
    if (mes === period) conPaga.add(k.leg); else hayMesAnterior = true;
    for (const [i, v] of b.valores(k)) {
      if (!v) continue;
      if (!tipoDe.has(i)) {
        tipoDe.set(i, tipoDePorcentaje(b.nombre(i), () => usadoEnContribucion(i)) || (FIJO_RE.test(b.nombre(i)) ? 'fijo' : null));
      }
      if (!tipoDe.get(i)) continue;
      const kk = `${i}|${mes}`;
      if (!valMes.has(kk)) valMes.set(kk, new Map());
      // Un ajuste del mes anterior pagado en éste ya sale con el porcentaje nuevo: no es el que el legajo tenía.
      if (mes === pa && k.pago.slice(0, 7) > pa && tipoDe.get(i) === 'alicuota' && alCierre.has(`${kk}|${k.leg}`)) continue;
      if (mes === pa && k.pago.slice(0, 7) <= pa) alCierre.add(`${kk}|${k.leg}`);
      valMes.get(kk).set(k.leg, v);
      if (tipoDe.get(i) === 'fijo') {
        const x = enPartes.get(`${kk}|${k.leg}`);
        enPartes.set(`${kk}|${k.leg}`, { imput: k.imput, suma: exacto(v + (x?.suma || 0)), porImput: { ...x?.porImput, [k.imput]: exacto(v + (x?.porImput[k.imput] || 0)) } });
      }
    }
  }
  const usados = [...tipoDe].filter(([, t]) => t && t !== 'articulo').map(([i]) => i).sort(porNumero);
  const articulos = [...tipoDe].filter(([, t]) => t === 'articulo').map(([i]) => i).sort(porNumero).map(i => {
    const act = valMes.get(`${i}|${period}`) || new Map(), ant = valMes.get(`${i}|${pa}`) || new Map();
    const cambian = [...act].filter(([l, v]) => ant.has(l) && ant.get(l) !== v).length;
    return `${conNombre(i)}, que cambió en ${plural(cambian, 'legajo', 'legajos')}`;
  });
  if (articulos.length) notas.push(`No se toman como alícuota de la ART porque «Art» y un número es un artículo del convenio, y ${tablaUsable(p, 'formulas_vigentes') ? 'la fórmula de ninguna contribución los usa' : 'el nombre no dice que sean de una contribución (el paquete no trae las fórmulas para confirmarlo)'}: ${articulos.join('; ')}.`);
  if (!hayMesAnterior) notas.push(`El paquete no trae pagas imputadas a ${pa}: no se pueden ver los cambios de un mes al otro.`);
  if (!usados.length) {
    notas.push('La base no guarda porcentajes ni fijos de contribuciones reconocibles por el nombre (porcentajes de contribuciones, ART fija, seguro de vida obligatorio): el control no tuvo nada que comparar.');
    notas.push('[FALTA: alícuotas de ART, seguro de vida y sindicatos por cliente (tablas)]');
    return {
      controlId: CONTROL_ID, period, filas: [], notas, parametrosCliente, partes, sinComparables: true,
      fueraDeLegajo: ['no se reconoció por el nombre ningún porcentaje ni fijo de contribuciones: nada se pudo comparar'],
      fichas: [{ label: 'Conceptos mirados', value: 0, sub: 'ninguno reconocible por el nombre', tone: 'warn' }],
      conteos: { evaluados: 0, alertas: 0, mirados: 0, cambiosGenerales: 0, sinSeguroDeVida: 0, pagasSindical: 0, alertasSindical: 0 },
    };
  }

  // ── Lo que hace falta de las tablas de Meta4 (`_tablas08`).
  const tab = new Map();
  const formasArt = armarFormulas(p).formas;
  const ilegiblesTab = [];
  leerValores(p, b, 'val_empresa', 'ID_EMPRESA', 'empresa', tab, ilegiblesTab);
  leerValores(p, b, 'val_sociedad', 'ID_SOCIEDAD', 'sociedad', tab, ilegiblesTab);
  const buscar = (nombres, re) => [...nombres].filter(([, n]) => re.test(n)).map(([i]) => i);
  const nomTab = new Map([...tab].map(([i, f]) => [i, f[0].nombre]));
  // Sin fórmula, la ART variable se reconoce por el nombre; la del SAC tiene otra base y no entra.
  // Un total de la ART variable (fórmula "valor = @6093 + @6094 + …", TIM 8852) tampoco: sumaría el SAC y
  // repetiría lo que ya se compara concepto por concepto.
  const variables = buscar(b.nomRl, R_ART_VARIABLE_RE).filter(i => !ALICUOTA_RE.test(b.nomRl.get(i)) && !/\bsac\b/i.test(b.nomRl.get(i)));
  const varPorNombre = variables.filter(i => !formasArt.get(i)?.esTotal);
  /**
   * ¿El concepto sólo repite o suma otros que se liquidaron en el mes y que este control ya mira aparte? Sumarlo
   * contaría dos veces, o compararía la ART variable contra el valor de la fija (Bonafide: "Total ART Fijo" es
   * "ACABA(#6093)"). El que copia el valor cargado en la tabla (6050 = 6049) no es una copia: es el que se controla. Sí lo es el que
   * repite una ART fija liquidada, aunque el valor esté cargado con el número de ésta (Toyota: 8850 = 6050).
   */
  const tVar = buscar(nomTab, T_ART_VARIABLE_RE);
  const conFormulaArt = armarFormulas(p).sobre(new Set(tVar));
  const miradoAparte = (c) => conFormulaArt.has(c) || varPorNombre.includes(c)
    || (!T_ART_FIJA_RE.test(b.nombre(c)) && (R_ART_FIJA_RE.test(b.nombre(c)) || SCVO_RE.test(b.nombre(c))));
  const esCopia = (i) => {
    const de = formasArt.get(i)?.repite || [];
    return de.length > 0 && de.every(c => c !== i && !formasArt.get(c)?.repite.includes(i) && (!tab.has(c) || R_ART_FIJA_RE.test(b.nombre(c))) && b.liquidadoEnMes.has(c) && miradoAparte(c));
  };
  // En la ART variable, sumarlo hace que ninguna paga cierre con el porcentaje cargado y tapa al mal liquidado (D-184).
  const rVar = varPorNombre.filter(i => !esCopia(i));
  const copias = [...new Set([...usados.filter(i => tipoDe.get(i) === 'fijo'), ...varPorNombre])].filter(esCopia).sort(porNumero);
  // Los totales de la ART variable. En la paga que no trae el concepto que repite, el total va en su lugar.
  const totalesVar = variables.filter(i => !rVar.includes(i));
  const enLugarDe = (k, i) => (b.val(k, i) || !(conFormulaArt.has(i) || rVar.includes(i)) ? undefined
    : totalesVar.find(t => formasArt.get(t).repite.join() === i && b.val(k, t)));
  const x = {
    totalesVar, enLugarDe,
    tFijo: buscar(nomTab, T_ART_FIJA_RE), tVar, tScvo: buscar(nomTab, T_SCVO_RE),
    rFijo: buscar(b.nomRl, R_ART_FIJA_RE).filter(i => !esCopia(i)), rScvo: buscar(b.nomRl, SCVO_RE).filter(i => !esCopia(i)), rBase: buscar(b.nomRl, R_BASE_RE),
    rVar,
  };
  const empresaCache = new Map();
  const empresaDe = (leg, f) => {
    const k = `${leg}|${f}`;
    if (!empresaCache.has(k)) empresaCache.set(k, empresaAFecha(p, leg, f));
    return empresaCache.get(k);
  };
  const vigente = (tcods, leg, f) => valorVigente(tcods.flatMap(i => tab.get(i) || []), empresaDe(leg, f), f);
  // El valor puede estar cargado con el número del mismo concepto que se liquida (Toyota: 6050) y no en uno aparte (6049).
  const enTablaAparte = (i) => (x.rFijo.includes(i) ? x.tFijo : x.rScvo.includes(i) ? x.tScvo : []);
  const conceptosTabla = (i) => (enTablaAparte(i).length ? enTablaAparte(i) : tab.has(i) ? [i] : []);

  // Un fijo pagado en dos partes (1.624 en marzo y el ajuste de 13 en abril, imputado a marzo) vale la suma, si es la
  // suma lo que está cargado en Meta4. Con la última paga sola parecía que el legajo había bajado a 13. Si en el mes hubo otra
  // paga con su propio fijo (un anticipo de vacaciones), las partes son las imputadas a la misma fecha.
  for (const [k, { imput, suma, porImput }] of enPartes) {
    const [i, mes, l] = k.split('|');
    const v = valMes.get(`${i}|${mes}`).get(l), sumas = [suma, porImput[imput]].filter(y => Math.abs(y - v) > TOL);
    const t = sumas.length && conceptosTabla(i).length ? vigente(conceptosTabla(i), l, imput) : null;
    if (!t || Math.abs(exacto(t.valor - v)) <= TOL) continue;
    const cierra = sumas.find(y => Math.abs(exacto(t.valor - y)) <= TOL);
    if (cierra !== undefined) valMes.get(`${i}|${mes}`).set(l, cierra);
  }

  // ── 1 (sigue). Cambios de un mes al otro.
  const scvo = usados.filter(i => SCVO_RE.test(b.nombre(i)));
  const legajos = new Set();
  let persistentes = [];
  const resumenConc = [], noSonPorcentaje = [], noLiquidados = [];
  const cuentas = new Map();             // legajo → cada porcentaje o fijo que se le miró: el mes anterior, este mes y lo cargado en Meta4
  let mirados = 0, cambiosGenerales = 0;
  for (const i of usados) {
    if (copias.includes(i)) continue;
    const act = valMes.get(`${i}|${period}`) || new Map(), ant = valMes.get(`${i}|${pa}`) || new Map();
    const nom = conNombre(i);
    const esPorcentaje = tipoDe.get(i) === 'alicuota';
    const fmt = esPorcentaje ? (y => `${porc(y)} %`) : pesos;
    const { valor: mAct, parte: sAct } = moda(act);
    const { valor: mAnt, parte: sAnt } = moda(ant);
    if (esPorcentaje && (mAct !== null ? mAct : mAnt) > 100) {
      // No es un porcentaje (hay bases que guardan 1370 para 1,37 %): se controla por su fórmula contra la tabla.
      noSonPorcentaje.push(`${nom}: ${porc(mAct !== null ? mAct : mAnt)}`);
      continue;
    }
    if (!act.size) {
      if ([...ant.keys()].some(l => conPaga.has(l))) noLiquidados.push(nom);
      continue;
    }
    mirados++;
    for (const l of act.keys()) legajos.add(l);
    const base = { parte: 'Cambios', concepto: nom };
    // 0. Fijo que el legajo tenía el mes anterior y este mes, con pagas imputadas al mes, no tiene. El seguro de
    // vida de un legajo liquidado en el mes sale más abajo (punto 4) y no se repite acá.
    if (!esPorcentaje) {
      const conPagaAntes = [...ant.keys()].filter(y => conPaga.has(y) && !(scvo.includes(i) && b.liquidados.has(y)));
      const faltan = conPagaAntes.filter(y => !act.has(y)).sort(porLegajo);
      for (const l of faltan) legajos.add(l);
      if (axton && faltaEnElReporte(faltan.length, conPagaAntes.length)) {
        const cuantos = `${faltan.length} de ${plural(conPagaAntes.length, 'legajo', 'legajos')}`;
        h(null, 'revisar', `${nom}: ${cuantos} lo tenían el mes anterior y este mes no: puede ser que los reportes no traigan las contribuciones, o que la mensual todavía no esté liquidada. No se marca legajo por legajo.`,
          { ...base, quien: cuantos, clave: `falta-${i}` });
        fueraDeLegajo.push(`${cuantos} sin ${nom}, que tenían el mes anterior (puede ser que el reporte no lo traiga)`);
        faltan.length = 0;
      }
      for (const l of faltan) {
        h(l, 'revisar', `${nom}: lo tenía el mes anterior (${fmt(ant.get(l))}) y este mes tiene pagas imputadas al mes sin el concepto.`, { ...base, esperado: centavos(ant.get(l)) });
      }
    }
    resumenConc.push(`${b.nombre(i)} ${fmt(mAct)}`);
    // Lo cargado en Meta4 para la empresa de cada legajo.
    const tcods = conceptosTabla(i), deSuNumero = !esPorcentaje && tcods.length > 0 && !enTablaAparte(i).length;
    const suTabla = (l) => (tcods.length ? vigente(tcods, l, b.fin)?.valor ?? null : null);
    const confirma = (l, v) => { const t = suTabla(l); return t !== null && Math.abs(exacto(t - v)) <= TOL; };
    for (const [l, v] of act) agregar(cuentas, l, [nom, ant.has(l) ? fmt(ant.get(l)) : null, fmt(v), suTabla(l) === null ? null : fmt(suTabla(l))]);
    // El cambio está cargado en Meta4, pero para la empresa de éstos hay cargado otro valor: con legajo si son pocos, y si no en un aviso.
    const otroCargado = (ls, desde, hasta) => {
      const porValor = new Map();
      for (const l of ls) if (suTabla(l) !== null && !confirma(l, hasta)) agregar(porValor, suTabla(l), l);
      for (const [t, suyos] of porValor) {
        const texto = `pasó de ${fmt(desde)} a ${fmt(hasta)} como el resto, pero para su empresa Meta4 tiene cargado ${fmt(t)}`;
        if (suyos.length < BLOQUE_MINIMO) { for (const l of suyos.sort(porLegajo)) h(l, 'revisar', `${nom}: ${texto}.`, base); continue; }
        h(null, 'revisar', `${nom}: ${texto} (${plural(suyos.length, 'legajo', 'legajos')}). Confirmar cuál es el valor vigente.`,
          { ...base, quien: `${plural(suyos.length, 'legajo', 'legajos')} · ${nom}`, clave: `otro-${i}-${desde}-${t}` });
        fueraDeLegajo.push(`${nom}: ${plural(suyos.length, 'legajo', 'legajos')} con ${fmt(hasta)}, y para su empresa Meta4 tiene cargado ${fmt(t)}`);
      }
      return [...porValor.values()].flat();
    };
    // 1. Cambio del valor general de un mes al otro.
    const cambioGeneral = mAnt !== null && mAct !== mAnt && sAct >= MODA_MINIMA && sAnt >= MODA_MINIMA;
    if (cambioGeneral) {
      cambiosGenerales++;
      const nCamb = [...act].filter(([l, v]) => ant.has(l) && ant.get(l) !== v).length;
      const conGeneral = [...act.keys()].sort().filter(l => act.get(l) === mAct), confirmados = conGeneral.filter(l => confirma(l, mAct));
      const generalCargado = confirmados.length >= conGeneral.length * MODA_MINIMA;
      const t = tcods.length ? vigente(tcods, generalCargado ? confirmados[0] : conGeneral.find(l => !confirma(l, mAct)), b.fin) : null;
      const comun = { ...base, quien: `Todos los legajos · ${nom}`, clave: `cambio-${i}` };
      if (generalCargado) {
        h(null, 'explicado', `${nom} pasó de ${fmt(mAnt)} a ${fmt(mAct)} este mes (${plural(nCamb, 'legajo', 'legajos')}): es el valor vigente cargado en Meta4 para el mes (${origenTxt(t)}).`, comun);
        if (esPorcentaje) otroCargado(conGeneral.filter(l => ant.get(l) === mAnt), mAnt, mAct);
      } else {
        h(null, 'revisar', `${nom} pasó de ${fmt(mAnt)} a ${fmt(mAct)} este mes (${plural(nCamb, 'legajo', 'legajos')})`
          + `${t !== null ? `; lo cargado en Meta4 dice ${fmt(t.valor)} para el mes` : '; no hay valor cargado en Meta4 para comparar'}. Confirmar que es el valor vigente.`, comun);
        fueraDeLegajo.push(`${nom} cambió para todos (de ${fmt(mAnt)} a ${fmt(mAct)}) y lo cargado en Meta4 no lo confirma`);
      }
    }
    // Al revés: todos siguen en el fijo del mes anterior y Meta4 ya tiene cargado otro para este mes (Toyota, octubre: 1.935 por 1.971).
    // Sólo si el que se liquidó es el que su empresa tenía cargado en alguno de los meses de antes: si no, la tabla no es de donde sale.
    if (deSuNumero && !cambioGeneral && mAct !== null && mAct === mAnt && sAct >= MODA_MINIMA && sAnt >= MODA_MINIMA) {
      const conGeneral = [...act.keys()].sort(porLegajo).filter(l => act.get(l) === mAct && ant.get(l) === mAct), porValor = new Map();
      const cargadoAntes = (l) => Array.from({ length: MESES_ATRAS }, (_, n) => ultimoDia(mesMas(period, -1 - n))).some(f => esValor(vigente(tcods, l, f), mAct));
      for (const l of conGeneral) {
        const t = vigente(tcods, l, enPartes.get(`${i}|${period}|${l}`)?.imput || b.fin);
        if (t && Math.abs(exacto(t.valor - mAct)) > TOL && cargadoAntes(l)) agregar(porValor, t.valor, l);
      }
      const orden = [...porValor].sort((y, z) => z[1].length - y[1].length), n = orden.reduce((s, [, ls]) => s + ls.length, 0);
      if (n && n >= conGeneral.length * MODA_MINIMA) {
        const texto = `${nom} sigue en ${fmt(mAct)} y lo cargado en Meta4 para este mes es ${orden.map(([v, ls]) => `${fmt(v)} (${plural(ls.length, 'legajo', 'legajos')})`).join(' y ')}`;
        h(null, 'revisar', `${texto}. Puede ser que se haya cargado después de liquidar, o que el cliente use siempre el del mes anterior. Fijate si se ajusta el mes que viene.`,
          { ...base, quien: `Todos los legajos · ${nom}`, clave: `sin-actualizar-${i}` });
        fueraDeLegajo.push(texto);
      }
    }
    // 2. Por legajo: cambio respecto de su mes anterior (si hubo cambio general, sólo el que no es ese cambio), o
    // alta con un valor distinto del resto.
    // El fijo en el que casi todos quedaron en el valor cargado en Meta4, viniendo de más de un valor (DLA: unos con el
    // ajuste del mes anterior y otros todavía no): es el cambio general, y sale en un aviso. Uno suelto, o el que venía de un
    // valor que nunca estuvo cargado, sale con su legajo.
    const tAct = !esPorcentaje && !cambioGeneral && mAct !== null && sAct >= MODA_MINIMA && conceptosTabla(i).length
      ? (l => vigente(conceptosTabla(i), l, b.fin)) : null;
    const pasaron = new Map();           // valor anterior → legajos que pasaron de ese valor al cargado en Meta4
    for (const [l, v] of tAct ? act : []) {
      if (v === mAct && ant.has(l) && ant.get(l) !== v && esValor(tAct(l), v)) agregar(pasaron, ant.get(l), l);
    }
    const cargados = tAct ? conceptosTabla(i).flatMap(c => tab.get(c) || []).map(f => f.valor) : [];
    for (const [desde, ls] of pasaron) {
      if (ls.length < 2 || ls.length < act.size * GRUPO_MINIMO || !cargados.some(v => Math.abs(exacto(v - desde)) <= TOL)) pasaron.delete(desde);
    }
    const alVigente = new Set([...pasaron.values()].flat());
    // Un porcentaje que cambia igual para casi todos los que tenían el mismo valor es de la empresa y no de la persona, aunque en la base
    // convivan dos o más zonas. Sale en un aviso con cada grupo; con legajo quedan el que no siguió a su grupo y el que tiene cargado otro valor.
    const enBloque = new Map();          // 'valor anterior|valor de este mes' → legajos
    for (const [l, v] of esPorcentaje ? act : []) {
      if (ant.has(l) && ant.get(l) !== v && !(cambioGeneral && ant.get(l) === mAnt && v === mAct)) agregar(enBloque, `${ant.get(l)}|${v}`, l);
    }
    const grupos = [], deBloque = new Set();
    for (const [k, ls] of [...enBloque].sort((y, z) => z[1].length - y[1].length)) {
      const [desde, hasta] = k.split('|').map(Number), loTenian = [...act.keys()].filter(l => ant.get(l) === desde);
      if (ls.length < BLOQUE_MINIMO || ls.length < act.size * GRUPO_MINIMO || ls.length < loTenian.length * MODA_MINIMA) continue;
      const ok = ls.filter(l => confirma(l, hasta)).length >= ls.length * MODA_MINIMA, otros = ok ? otroCargado(ls, desde, hasta) : [], suyos = ls.filter(l => !otros.includes(l));
      const cargados = [...new Set(suyos.map(suTabla))];
      grupos.push({ ok, texto: `de ${fmt(desde)} a ${fmt(hasta)} (${plural(suyos.length, 'legajo', 'legajos')}${ok || !tcods.length ? '' : cargados.length === 1 && cargados[0] !== null ? `; cargado en Meta4: ${fmt(cargados[0])}` : '; sin un único valor cargado en Meta4'})` });
      for (const l of ls) deBloque.add(l);
      for (const l of loTenian.filter(l => act.get(l) === desde && !confirma(l, desde)).sort(porLegajo)) {
        h(l, 'revisar', `${nom}: sigue en ${fmt(desde)} y los otros ${ls.length} legajos que tenían ese valor pasaron a ${fmt(hasta)}.`, base);
      }
    }
    if (grupos.length) {
      if (!cambioGeneral) cambiosGenerales++;
      const texto = `${nom} pasó ${grupos.map(g => g.texto).join(' y ')}`, ok = grupos.every(g => g.ok);
      h(null, ok ? 'explicado' : 'revisar', `${texto} este mes${ok ? ': es lo vigente cargado en Meta4' : `${tcods.length ? '' : '; no hay valor cargado en Meta4 para comparar'}. Confirmar que ${grupos.length === 1 ? 'es el valor vigente' : 'son los valores vigentes'}`}.`,
        { ...base, quien: `${plural(deBloque.size, 'legajo', 'legajos')} · ${nom}`, clave: `bloque-${i}` });
      if (!ok) fueraDeLegajo.push(`${nom} pasó ${grupos.map(g => g.texto).join(' y ')}: ${tcods.length ? 'lo cargado en Meta4 no lo confirma' : 'no hay valor cargado en Meta4 para confirmarlo'}`);
    }
    // Al que el mes anterior le ajustaron el fijo hasta el valor cargado para ese mes, y ahora tiene el cargado para éste, no le cambió
    // nada más que al resto (Toyota: 1.935 de octubre más el ajuste de 36, y 2.010 en noviembre).
    const veniaDelCargado = (l) => !esPorcentaje && tcods.length > 0 && esValor(vigente(tcods, l, enPartes.get(`${i}|${pa}|${l}`).imput), ant.get(l));
    const paso = cambioGeneral || alVigente.size > 0;
    let delCargadoAlCargado = 0;
    const dice = (l) => (deSuNumero && suTabla(l) !== null ? `; lo cargado en Meta4 para el mes es ${fmt(suTabla(l))}` : '');
    for (const [l, v] of [...act].sort((y, z) => porLegajo(y[0], z[0]))) {
      if (ant.has(l) && ant.get(l) !== v) {
        if (cambioGeneral && ant.get(l) === mAnt && v === mAct) continue;
        if (alVigente.has(l) || deBloque.has(l)) continue;
        if (paso && v === mAct && confirma(l, v) && veniaDelCargado(l)) { delCargadoAlCargado++; continue; }
        h(l, 'revisar', `${nom}: ${fmt(ant.get(l))} el mes anterior y ${fmt(v)} este mes${v !== mAct ? dice(l) : ' (ahora igual que el resto)'}.`,
          { ...base, liquidado: esPorcentaje ? null : centavos(v), esperado: esPorcentaje ? null : centavos(ant.get(l)) });
      } else if (!ant.has(l) && mAct !== null && sAct >= MODA_MINIMA && v !== mAct && act.size > 1) {
        h(l, 'revisar', `${nom}: entra este mes con ${fmt(v)} y el resto tiene ${fmt(mAct)}.`,
          { ...base, liquidado: esPorcentaje ? null : centavos(v), esperado: esPorcentaje ? null : centavos(mAct) });
      } else if (deSuNumero && paso && ant.has(l) && v !== mAct && confirma(l, mAct)) {
        // El valor de la paga no se compara contra la tabla cuando está cargado con el número del mismo concepto: se dice acá.
        h(l, 'revisar', `${nom}: sigue en ${fmt(v)} y el resto pasó a ${fmt(mAct)}, que es lo cargado en Meta4 para el mes.`, { ...base, liquidado: centavos(v), esperado: centavos(mAct) });
      } else if (ant.has(l) && mAct !== null && sAct >= MODA_MINIMA && v !== mAct) {
        persistentes.push({ leg: l, concepto: i, texto: `${l} ${b.nombre(i)}: ${fmt(v)}` });
      }
    }
    if (delCargadoAlCargado) notas.push(`${nom}: ${plural(delCargadoAlCargado, 'legajo tenía', 'legajos tenían')} el mes anterior, con los ajustes que se le imputaron, el valor que Meta4 tiene cargado para ese mes, y ahora ${delCargadoAlCargado === 1 ? 'tiene' : 'tienen'} el de éste: no se ${delCargadoAlCargado === 1 ? 'marca' : 'marcan'}.`);
    if (alVigente.size) {
      const grupos = [...pasaron].sort((y, z) => z[1].length - y[1].length).map(([desde, ls]) => `${fmt(desde)} (${plural(ls.length, 'legajo', 'legajos')})`);
      h(null, 'explicado', `${nom} pasó a ${fmt(mAct)} este mes, que es el valor vigente cargado en Meta4. Venían de ${grupos.join(' y ')}.`,
        { ...base, quien: `${plural(alVigente.size, 'legajo', 'legajos')} · ${nom}`, clave: `al-vigente-${i}` });
    }
  }
  parte('cambios', 'Cambios de un mes al otro', hayMesAnterior ? 'corrio' : 'no_corrio',
    hayMesAnterior ? `${plural(mirados, 'concepto mirado', 'conceptos mirados')}` : `el paquete no trae pagas imputadas a ${pa}`);

  // ── 2. Contra los valores cargados en Meta4.
  const notasTabla = [];
  const legsTabla = contraTablas({ p, b, x, tab, vigente, h, notasTabla, parte, fueraDeLegajo, conNombre });
  for (const l of legsTabla) legajos.add(l);
  const totales = totalesContraFormula({ b, x, copias, formas: formasArt, h, fueraDeLegajo, conNombre });
  for (const l of totales.legs) legajos.add(l);
  if (ilegiblesTab.length) {
    notasTabla.push(`${plural(ilegiblesTab.length, 'fila', 'filas')} de los valores cargados en Meta4 (val_empresa, val_sociedad) con el concepto o el valor vacío o ilegible no se ${ilegiblesTab.length === 1 ? 'usa' : 'usan'} (no se toman como cero): `
      + `${ilegiblesTab.slice(0, MAX_ILEGIBLES).map(y => `concepto ${y.concepto}, ${y.tabla === 'val_empresa' ? 'empresa' : 'sociedad'} ${y.id} (dice "${y.dice}")`).join('; ')}${ilegiblesTab.length > MAX_ILEGIBLES ? ` y ${ilegiblesTab.length - MAX_ILEGIBLES} más` : ''}.`);
  }

  // ── 3. Sindical: lo liquidado contra el valor del convenio o del sindicato del legajo.
  const antesSindical = filas.length;
  const sind = sindical({ p, b, period, pa, empresaDe, h, parte, fueraDeLegajo, parametrosCliente, conNombre });
  for (const l of sind.legs) legajos.add(l);
  const filasSindical = filas.slice(antesSindical);
  for (const f of filasSindical) f.sindical = true;
  // Los que la parte sindical ya marcó (la paga guardó un valor distinto del de la tabla) no van en la lista de
  // "no se marcan": van aparte, remitiendo a su alerta.
  const persistentesMarcados = persistentes.filter(y => sind.marcados.has(`${y.leg}|${y.concepto}`)).map(y => y.texto);
  persistentes = persistentes.filter(y => !sind.marcados.has(`${y.leg}|${y.concepto}`)).map(y => y.texto);

  // ── 4. Seguro de vida obligatorio: legajo liquidado sin el concepto en el mes.
  const sinScvo = [];
  if (scvo.length) {
    for (const l of [...b.liquidados].sort(porLegajo)) {
      // El seguro de otro mes pagado en éste (un ajuste) no es el del mes, si el legajo tiene pagas imputadas al mes.
      if (b.pm.some(k => k.leg === l && (!conPaga.has(l) || k.imput.slice(0, 7) === period) && scvo.some(i => b.val(k, i)))) continue;
      sinScvo.push(l);
    }
    const extra = { parte: 'Seguro de vida', concepto: scvo.map(conNombre).join(', ') };
    if (axton && faltaEnElReporte(sinScvo.length, b.liquidados.size)) {
      const cuantos = `${sinScvo.length} de ${plural(b.liquidados.size, 'legajo', 'legajos')}`;
      h(null, 'revisar', `${cuantos} sin seguro de vida obligatorio (${scvo.join(', ')}) en el mes: puede ser que los reportes no traigan las contribuciones, o que la mensual todavía no esté liquidada. `
        + 'No se marca legajo por legajo: bajá el Totales de Concepto con las contribuciones y volvé a correrlo.', { ...extra, quien: cuantos });
      fueraDeLegajo.push(`${cuantos} sin seguro de vida obligatorio (puede ser que el reporte no lo traiga)`);
    } else {
      for (const l of sinScvo) h(l, 'real', `Sin seguro de vida obligatorio (${scvo.join(', ')}) en el mes.`, extra);
    }
    for (const l of b.liquidados) legajos.add(l);
    parte('seguro_vida_falta', 'Seguro de vida obligatorio: quién no lo tiene', 'corrio', `${plural(b.liquidados.size, 'legajo liquidado', 'legajos liquidados')}, ${sinScvo.length} sin el concepto`);
  } else if (axton) {
    parte('seguro_vida_falta', 'Seguro de vida obligatorio: quién no lo tiene', 'no_corrio', 'los reportes no traen el concepto');
    fueraDeLegajo.push('los reportes no traen el seguro de vida obligatorio (no se pudo controlar)');
  } else {
    parte('seguro_vida_falta', 'Seguro de vida obligatorio: quién no lo tiene', 'no_aplica', 'el cliente no liquida seguro de vida obligatorio (la base no tiene el concepto)');
  }

  // ── Notas, en el orden del script.
  for (const n of notasTabla) notas.push(`Contra lo cargado en Meta4 · ${n}`);
  for (const n of sind.notas) notas.push(`Sindical · ${n}`);
  notas.push(`Valores del mes (el que tiene la mayoría): ${resumenConc.join('; ') || 'ninguno'}.`);
  notas.push('Se reconocen por el nombre: porcentajes de contribuciones y aportes, ART fija y seguro de vida obligatorio. Avisa cuando el valor general, o el de un grupo entero, cambia de un mes al otro, '
    + `cuando un legajo cambia el suyo, cuando un legajo nuevo entra con uno distinto del que tiene al menos el ${Math.round(MODA_MINIMA * 100)} % de los legajos y cuando un legajo que tenía ART fija o seguro de vida el mes anterior no lo tiene en sus pagas de este mes.`);
  if (noSonPorcentaje.length) notas.push(`No se toman como alícuota porque su valor más común pasa de 100 (no es un porcentaje): ${noSonPorcentaje.join('; ')}.`);
  notas.push(...totales.notas);
  const soloRepiten = copias.filter(i => !totales.conNota.has(i));
  if (soloRepiten.length) {
    notas.push(`No se ${soloRepiten.length === 1 ? 'compara' : 'comparan'} porque la fórmula de Meta4 sólo repite o suma conceptos que ya se liquidan aparte: `
      + `${soloRepiten.map(i => `${conNombre(i)}, que es ${formasArt.get(i).repite.map(conNombre).join(' más ')}`).join('; ')}.`);
  }
  if (noLiquidados.length) notas.push(`Se liquidaron el mes anterior y este mes no los tiene ningún legajo (no se marcan uno por uno): ${noLiquidados.join('; ')}.`);
  if (persistentes.length) {
    notas.push(`Legajos que ya tenían un valor distinto del resto el mes anterior y lo mantienen (no se marcan): ${persistentes.slice(0, MAX_PERSISTENTES).join('; ')}`
      + `${persistentes.length > MAX_PERSISTENTES ? ` y ${persistentes.length - MAX_PERSISTENTES} más` : ''}.`);
  }
  if (persistentesMarcados.length) {
    notas.push('Legajos que ya tenían un valor distinto del resto el mes anterior y lo mantienen, y que SÍ tienen alerta en la parte sindical porque el concepto se liquidó con ese valor y no con el de la tabla '
      + `(ver la alerta del legajo): ${persistentesMarcados.join('; ')}.`);
  }
  if (!scvo.length) {
    notas.push(axton ? 'Los reportes no traen el concepto de seguro de vida obligatorio: bajá el Totales de Concepto con las contribuciones y volvé a correrlo.'
      : 'La base no tiene el concepto de seguro de vida obligatorio: no aplica.');
  }

  filas.sort((f, g) => (f.legajo === '') - (g.legajo === '') || porLegajo(f.legajo, g.legajo) || String(f.parte).localeCompare(String(g.parte)) || String(f.pago).localeCompare(String(g.pago)));
  const conAlerta = new Set(filas.filter(f => f.alerta && f.legajo !== '').map(f => f.legajo));
  // Un legajo con un hallazgo es un legajo mirado: la cuenta de "para revisar" nunca pasa la de evaluados.
  for (const l of conAlerta) legajos.add(l);
  const alertasSindical = filasSindical.filter(f => f.alerta).length;
  const distintos = new Set(filas.filter(f => f.alerta && f.legajo !== '' && !f.sindical && f.parte !== 'Seguro de vida').map(f => f.legajo)).size;
  notas.unshift(`${plural(mirados, 'concepto de contribuciones mirado', 'conceptos de contribuciones mirados')} en ${plural(legajos.size, 'legajo', 'legajos')}; `
    + `${plural(cambiosGenerales, 'cambio general', 'cambios generales')}, ${plural(distintos, 'legajo', 'legajos')} con alícuota o fijo distinto`
    + `${scvo.length ? `; ${sinScvo.length} sin seguro de vida obligatorio` : ''}`
    + `${sind.pagas || alertasSindical ? `; sindical: ${plural(sind.pagas, 'paga comparada', 'pagas comparadas')}, ${plural(alertasSindical, 'alerta', 'alertas')}` : ''}.`);
  const sinComparables = legajos.size === 0;
  if (sinComparables) fueraDeLegajo.push('ningún legajo se pudo comparar');
  const estadoTxt = { corrio: 'corrió', con_menos: 'corrió con menos', no_aplica: 'no aplica', no_corrio: 'no corrió' };
  notas.push(`Qué parte corrió: ${partes.map(y => `${y.nombre}: ${estadoTxt[y.estado]}${y.detalle ? ` (${y.detalle})` : ''}`).join('; ')}.`);
  const noCorrieron = partes.filter(y => y.estado === 'no_corrio').length;
  const miradas = [...legajos].filter(l => !conAlerta.has(l)).sort(porLegajo).map(l => {
    const cuenta = cuentas.get(l) || [], cambian = cuenta.filter(([, antes, ahora]) => antes !== null && antes !== ahora).map(([c]) => c), nuevo = cuenta.length && cuenta.every(([, antes]) => antes === null);
    return { legajo: l, cuenta, dice: !cuenta.length ? 'Sin porcentajes ni fijos para comparar con el mes anterior'
      : nuevo ? `Entra este mes: ${plural(cuenta.length, 'concepto', 'conceptos')}, sin mes anterior para comparar`
        : cambian.length ? `Cambió como el resto: ${cambian.join(' y ')}. ${cuenta.length > cambian.length ? 'Lo demás está igual que el mes anterior' : ''}`.trim()
          : `${plural(cuenta.length, 'concepto', 'conceptos')} con el mismo valor que el mes anterior` };
  });
  return {
    controlId: CONTROL_ID, period, filas, miradas, columnasMiradas: ['Concepto', 'Mes anterior', 'Este mes', 'Cargado en Meta4'], notas, parametrosCliente, fueraDeLegajo, partes,
    ...(sinComparables ? { sinComparables: true } : {}),
    fichas: [
      { label: 'Conceptos mirados', value: mirados, sub: `${plural(cambiosGenerales, 'cambio general', 'cambios generales')} de un mes al otro` },
      { label: 'Sindical', value: sind.pagas, sub: `pagas comparadas; ${plural(alertasSindical, 'alerta', 'alertas')}` },
      { label: 'Sin seguro de vida', value: scvo.length ? sinScvo.length : 'no aplica', sub: scvo.length ? 'legajos liquidados sin el concepto' : 'el cliente no lo liquida', tone: sinScvo.length ? 'warn' : undefined },
      { label: 'Partes que no corrieron', value: noCorrieron, sub: noCorrieron ? 'falta una tabla: ver las notas' : 'de las que aplican al cliente', tone: noCorrieron ? 'warn' : undefined },
    ],
    legajosAlerta: [...conAlerta],
    conteos: { evaluados: legajos.size, alertas: conAlerta.size, mirados, cambiosGenerales, sinSeguroDeVida: sinScvo.length,
      pagasSindical: sind.pagas, alertasSindical, distintos },
  };
}

/**
 * Los totales que sólo repiten o suman otros conceptos no se recalculan, pero en cada paga tienen que dar, al centavo,
 * lo que repiten (con un "si", cualquiera de sus resultados). El de la ART variable que no da se marca en su legajo; si
 * no da en ninguna paga no se sabe cuál está mal, y sale en un solo aviso. El de la ART fija o del seguro de vida va en
 * una nota, sin cambiar el color (D-184).
 */
function totalesContraFormula({ b, x, copias, formas, h, fueraDeLegajo, conNombre }) {
  const legs = new Set(), conNota = new Set(), notas = [];
  for (const i of [...new Set([...copias, ...x.totalesVar])].sort(porNumero)) {
    const { resultados, repite } = formas.get(i);
    if (!repite.length || !repite.every(b.conColumna)) continue;
    const nom = conNombre(i), deQue = repite.map(conNombre).join(' y ');
    const distintas = [];
    let iguales = 0, solo = 0;
    for (const k of b.pm) {
      const v = b.val(k, i);
      if (!v) continue;
      const enSuLugar = repite.length === 1 ? x.enLugarDe(k, repite[0]) : undefined;
      if (enSuLugar === i) { solo++; continue; }
      const da = resultados.map(ids => b.suma(k, enSuLugar ? [enSuLugar] : ids));
      const esperado = da.reduce((m, y) => (Math.abs(v - y) < Math.abs(v - m) ? y : m));
      if (Math.abs(exacto(v - esperado)) <= TOL) iguales++;
      else distintas.push({ k, v, esperado });
    }
    if (solo) { conNota.add(i); notas.push(`${nom}: en ${plural(solo, 'paga', 'pagas')} no está ${deQue}, que es lo que repite su fórmula de Meta4. Ahí se toma el total en su lugar.`); }
    if (!distintas.length) continue;
    const cuenta = `${plural(iguales, 'paga igual', 'pagas iguales')} y ${plural(distintas.length, 'distinta', 'distintas')}`;
    if (!x.totalesVar.includes(i)) {
      const ls = [...new Set(distintas.map(y => y.k.leg))];
      notas.push(`${nom} no siempre da lo que repite su fórmula de Meta4 (${deQue}): ${cuenta} (${ls.slice(0, MAX_PERSISTENTES).join(', ')}${ls.length > MAX_PERSISTENTES ? ` y ${ls.length - MAX_PERSISTENTES} más` : ''}). `
        + 'Este aviso no cambia el color: confirmá si es a propósito.');
      continue;
    }
    conNota.add(i);
    notas.push(`${nom} contra lo que repite su fórmula de Meta4 (${deQue}): ${cuenta}.`);
    const base = { parte: 'Total contra su fórmula', concepto: nom };
    if (!iguales && distintas.length > 1) {
      h(null, 'revisar', `${nom}: en ninguna de las ${distintas.length} pagas da lo que repite su fórmula de Meta4 (${deQue}). Revisá cómo se calcula ese total en este cliente.`,
        { ...base, quien: `Sin comparar · ${nom}`, clave: `total-${i}` });
      fueraDeLegajo.push(`${nom}: en ninguna paga da lo que repite su fórmula de Meta4 (${deQue})`);
      continue;
    }
    for (const { k, v, esperado } of distintas) {
      legs.add(k.leg);
      h(k.leg, 'revisar', `${nom}: liquidado ${pesos(v)} en la paga ${k.pago}. Su fórmula de Meta4 sólo repite o suma ${deQue}, y en esa paga eso da ${pesos(esperado)}.`,
        { ...base, pago: k.pago, liquidado: centavos(v), esperado: centavos(esperado), diferencia: exacto(v - esperado) });
    }
  }
  return { legs, conNota, notas };
}

// ── 2. ART fija, ART variable y seguro de vida contra lo cargado en Meta4 ───

function contraTablas({ p, b, x, tab, vigente, h, notasTabla: notas, parte, fueraDeLegajo, conNombre }) {
  const legs = new Set();
  const liquida = (ids) => ids.some(i => b.liquidadoEnMes.has(i));
  if (!tab.size) {
    notas.push('[FALTA: val_sociedad / val_empresa (valores cargados por sociedad y por empresa en Meta4); sin ellos no se compara contra lo cargado]');
    const pendientes = [['art_fija', 'ART fija', x.rFijo], ['seguro_vida', 'Seguro de vida obligatorio', x.rScvo], ['art_variable', 'ART variable', x.rVar]];
    for (const [id, nombre, rcods] of pendientes) {
      if (liquida(rcods)) {
        parte(id, nombre, 'no_corrio', 'el paquete no trae los valores cargados en Meta4 (val_sociedad, val_empresa)');
        fueraDeLegajo.push(`${nombre}: se liquidó y no se pudo recalcular (el paquete no trae los valores cargados en Meta4)`);
      } else parte(id, nombre, 'no_aplica', 'no se liquida en el mes');
    }
    return legs;
  }
  const sinValor = (n, nombre, id) => {
    h(null, 'revisar', `${plural(n, 'paga', 'pagas')} de ${nombre} sin valor vigente cargado en Meta4 a su fecha: no se ${n === 1 ? 'comparó' : 'compararon'}.`,
      { parte: 'Contra lo cargado', concepto: nombre, quien: `Sin comparar · ${nombre}`, clave: `sin-tabla-${id}` });
    fueraDeLegajo.push(`${plural(n, 'paga', 'pagas')} de ${nombre} sin valor vigente cargado en Meta4 (sin comparar)`);
  };

  const fijo = (id, tcods, rcods, nombre) => {
    if (!tcods.length || !liquida(rcods)) {
      if (!liquida(rcods)) {
        notas.push(`${nombre}: no se liquida en el mes (no aplica).`);
        parte(id, nombre, 'no_aplica', 'no se liquida en el mes');
      } else {
        const mismos = rcods.filter(i => tab.has(i));
        const porQue = mismos.length ? `en los valores de Meta4 está con el número del mismo concepto que se liquida (${mismos.join(', ')}), que se mira sólo en los cambios de un mes al otro` : 'no está en los valores cargados en Meta4';
        notas.push(`${nombre}: se liquida y ${porQue}: no se recalculó.`);
        parte(id, nombre, 'no_corrio', porQue);
        fueraDeLegajo.push(`${nombre}: se liquidó y no se pudo recalcular (${porQue})`);
      }
      return;
    }
    // Un valor pagado en partes está bien si las partes suman lo cargado para el mes imputado: 1.624 pagados en marzo y
    // 13 en abril son los 1.637 de marzo. Comparado solo contra el mes en que se paga, el ajuste salía como diferencia.
    // Si el paquete no trae las pagas del mes imputado no se puede saber qué se pagó antes: se sigue marcando.
    const enDosPartes = (k, v) => {
      const deOtroMes = k.imput.slice(0, 7) < k.pago.slice(0, 7);
      if (deOtroMes && !p.mesesConPagos.includes(k.imput.slice(0, 7))) return false;
      // Cobró el mes sin el concepto y sólo tiene el ajuste de otro: falta el del mes, y el ajuste no lo puede tapar.
      const delMes = deOtroMes ? b.pm.filter(y => y.leg === k.leg && y.imput.slice(0, 7) === b.period) : [];
      if (delMes.length && !delMes.some(y => b.suma(y, rcods))) return false;
      const total = b.imputadoAlMes(k, rcods);
      const t = Math.abs(total - v) > TOL || k.imput.slice(0, 7) < k.pago.slice(0, 7) ? vigente(tcods, k.leg, k.imput) : null;
      return t !== null && Math.abs(exacto(total - t.valor)) <= TOL;
    };
    let nOk = 0, sinTabla = 0, n = 0, nPartes = 0;
    for (const k of b.pm) {
      const v = b.suma(k, rcods);
      if (!v) continue;
      const t = vigente(tcods, k.leg, k.pago);
      legs.add(k.leg);
      if (t === null) { sinTabla++; continue; }
      n++;
      const dif = exacto(v - t.valor);
      if (Math.abs(dif) > TOL && enDosPartes(k, v)) { nOk++; nPartes++; continue; }
      if (Math.abs(dif) > TOL) {
        const veces = t.valor ? exacto(v / t.valor) : null;
        h(k.leg, 'revisar', `${nombre}: liquidado ${pesos(v)} en la paga ${k.pago} y lo cargado en Meta4 (${origenTxt(t)}) dice ${pesos(t.valor)}`
          + `${veces !== null && Number.isInteger(veces) && veces > 1 ? ` (${veces} veces el valor)` : ''}.`,
        { parte: 'Contra lo cargado', concepto: nombre, pago: k.pago, liquidado: centavos(v), esperado: centavos(t.valor), diferencia: dif });
      } else nOk++;
    }
    if (sinTabla) sinValor(sinTabla, `${nombre} (${tcods[0]})`, tcods[0]);
    notas.push(`${nombre}: ${plural(nOk, 'paga igual', 'pagas iguales')} a lo cargado en Meta4${nPartes ? ` (${plural(nPartes, 'pagada', 'pagadas')} en partes: lo imputado al mes suma el valor cargado para ese mes)` : ''}${sinTabla ? `; ${plural(sinTabla, 'paga', 'pagas')} sin valor vigente a su fecha (no se comparan)` : ''}.`);
    parte(id, nombre, 'corrio', `${plural(n, 'paga comparada', 'pagas comparadas')}`);
  };
  fijo('art_fija', x.tFijo, x.rFijo, 'ART fija');
  fijo('seguro_vida', x.tScvo, x.rScvo, 'Seguro de vida obligatorio');

  // ART variable, por la FÓRMULA de Meta4 de cada concepto liquidado: la base es la suma de conceptos que dice la
  // fórmula y el porcentaje real es el de la tabla dividido por el divisor de la fórmula.
  const F = armarFormulas(p);
  const formulas = new Map([...F.sobre(new Set(x.tVar))].filter(([i]) => b.nomRl.has(i)).sort((y, z) => porNumero(y[0], z[0])));
  const idsArt = [...new Set([...formulas.keys(), ...x.rVar, ...x.totalesVar])];
  let pagasFormula = 0, pagasSinRama = 0;
  for (const [i, { ramas, pct, divisor }] of formulas) {
    const nom = conNombre(i);
    const base = ramasTxt(ramas);
    const faltan = [...new Set(ramas.filter(Boolean).flat().map(([, cod]) => cod).filter(cod => !b.conColumna(cod)))].sort(porNumero);
    if (faltan.length) {
      notas.push(`${nom}: su fórmula usa la base ${base} y ${faltan.join(', ')} no está en el acumulado: no se controló.`);
      if (b.liquidadoEnMes.has(i)) fueraDeLegajo.push(`${nom}: se liquidó y no se pudo recalcular (la base de su fórmula no está en el acumulado)`);
      continue;
    }
    let n = 0, nOk = 0, sinTabla = 0, sinRama = 0, conRetro = 0, nPartes = 0, nImputado = 0;
    // La fórmula del paquete es la de hoy. Si después de esa fecha el porcentaje pasó a cargarse en otra escala (0,72 pasó a 7,23), el
    // valor de entonces se lleva a la de hoy. La prueba es la tabla: que de una vigencia a la siguiente, en la misma empresa o sociedad,
    // salte justo 10 o 100 veces (con 5 % de margen). El importe pagado no prueba nada: una ART diez veces mayor se marca.
    const escalas = new Set();
    const porcentajeA = (leg, f) => {
      const t = vigente([pct], leg, f);
      if (t === null) return t;
      const suyas = (tab.get(pct) || []).filter(r => r.nivel === t.nivel && r.id === t.id && (r.desde || '') >= (t.desde || '')).sort((y, z) => (y.desde || '').localeCompare(z.desde || ''));
      let e = 1;
      suyas.slice(1).forEach((r, n) => { e *= SALTOS_DE_ESCALA.find(q => suyas[n].valor && Math.abs(r.valor / suyas[n].valor / q - 1) <= MARGEN_ESCALA) ?? 1; });
      e = Number(e.toPrecision(6));
      if (e === 1) return t;
      escalas.add(`${pesos(exacto(t.valor * e))} donde dice ${pesos(t.valor)}`);
      return { ...t, valor: exacto(t.valor * e) };
    };
    // Una paga con el porcentaje viejo y otra del mismo mes con la diferencia: está bien si todo lo imputado al mes da con lo cargado.
    // Los mismos cuidados que con la ART fija pagada en partes.
    const enDosPartes = (k, cual, imp) => {
      const deOtroMes = k.imput.slice(0, 7) < k.pago.slice(0, 7);
      if (deOtroMes && (!p.mesesConPagos.includes(k.imput.slice(0, 7)) || b.pm.some(y => y.leg === k.leg && y.imput.slice(0, 7) === b.period && !b.val(y, cual)))) return false;
      const total = b.imputadoAlMes(k, [cual]);
      if (Math.abs(total - imp) <= TOL) return false;
      const t = porcentajeA(k.leg, k.imput);
      return t !== null && ramas.some(r => r && Math.abs(exacto(total - (sumar(r.map(([signo, cod]) => signo * b.imputadoAlMes(k, [cod]))) * t.valor) / divisor)) <= 2 * TOL);
    };
    const conOtras = [], tomadas = new Set();
    const porcentajes = new Set();
    for (const k of b.pm) {
      const cual = b.val(k, i) ? i : x.enLugarDe(k, i);
      if (!cual) continue;                   // no liquidado en la paga: no se compara
      const imp = b.val(k, cual);
      legs.add(k.leg);
      let t = porcentajeA(k.leg, k.pago);
      if (t === null) { sinTabla++; continue; }
      n++;
      // Un retroactivo de un mes anterior puede ir con el porcentaje que valía ese mes. Si a la paga del mes le falta la ART, no la tapa.
      const faltaLaDelMes = (y) => y.leg === k.leg && y.imput.slice(0, 7) === b.period && !b.val(y, cual) && ramas.some(r => r && Math.abs(b.baseFormula(y, r)) > 1);
      const anterior = k.imput.slice(0, 7) < k.pago.slice(0, 7) && !b.pm.some(faltaLaDelMes) ? porcentajeA(k.leg, k.imput) : null;
      if (anterior && anterior.valor !== t.valor && Math.abs(porRamas(b, k, ramas, imp, (y) => aCentavosPar((y * anterior.valor) / divisor)).dif) <= TOL) { t = anterior; nImputado++; }
      const real = exacto((t.valor * 100) / divisor);
      porcentajes.add(real);
      const { bs, esperado, dif, base: rama, sumandos: ramaS, sinCalcular } = porRamas(b, k, ramas, imp, (y) => aCentavosPar((y * t.valor) / divisor));
      if (Math.abs(dif) > TOL && enDosPartes(k, cual, imp)) { nOk++; nPartes++; continue; }
      if (sinCalcular) { n--; sinRama++; continue; }
      const con = Math.abs(dif) > TOL && queCierran(b, k, [i, ...x.totalesVar], idsArt, tomadas, y => b.baseFormula(y, ramaS),
        extra => Math.abs(exacto(imp - aCentavosPar(((bs + extra) * t.valor) / divisor))) <= TOL);
      if (con) { nOk++; if (con.delMes) conOtras.push(conQueCierra(k, con.otras)); else conRetro++; continue; }
      if (Math.abs(dif) > TOL) {
        h(k.leg, 'revisar', `${conNombre(cual)} de la paga ${k.pago}: liquidado ${pesos(imp)}; por su fórmula de Meta4 (base ${rama} = ${pesos(bs)}${ramas.length > 1 ? `, la más cercana de ${ramas.length} ramas` : ''}, por el ${porc(real)} % cargado, ${NIVEL_TXT[t.nivel]} ${t.id}) daría ${pesos(esperado)} (diferencia ${pesos(dif)}).`,
          { parte: 'Contra lo cargado', concepto: conNombre(cual), pago: k.pago, liquidado: centavos(imp), esperado, diferencia: dif });
      } else nOk++;
    }
    pagasFormula += n;
    pagasSinRama += sinRama;
    if (sinTabla) sinValor(sinTabla, nom, i);
    if (escalas.size) notas.push(`${nom}: después de este mes el valor de ${pct} pasó a cargarse en otra escala, y la fórmula es la de hoy: se tomó ${[...escalas].sort().join('; ')}.`);
    notas.push(`${nom}: ${plural(n, 'paga', 'pagas')} contra su fórmula de Meta4 (base ${base}, por ${[...porcentajes].sort((y, z) => y - z).map(porc).join(' o ') || '?'} %: el valor cargado en ${pct} dividido ${divisor}); ${plural(nOk, 'igual', 'iguales')}`
      + `${nImputado ? ` (${plural(nImputado, 'retroactivo', 'retroactivos')} con el porcentaje del mes al que se ${nImputado === 1 ? 'imputó' : 'imputaron'})` : ''}`
      + `${nPartes ? ` (${plural(nPartes, 'pagada', 'pagadas')} en partes: lo imputado al mes da con el porcentaje cargado)` : ''}`
      + `${conRetro ? ` (${plural(conRetro, 'cierra', 'cierran')} sumando a la base la de otra imputación pagada el mismo día sin el concepto: retroactivo)` : ''}`
      + `${conOtras.length ? `; ${notaDelMes(conOtras)}` : ''}`
      + `${sinRama ? `; ${plural(sinRama, 'paga no se recalculó', 'pagas no se recalcularon')}: no cierran con la base que se puede calcular y la fórmula tiene otra rama con términos que el paquete no trae` : ''}.`);
  }

  // Sin fórmula que se pueda leer (el paquete no trae formulas_vigentes, o la fórmula no es base por porcentaje):
  // importe liquidado sobre la remuneración imponible, contra el porcentaje cargado. La escala cambia por cliente (hay bases que
  // guardan 54 para 0,54 %): se toma la que explica la mayoría de las pagas y se informa. La base es SUPUESTA.
  const rVar = x.rVar.filter(i => !formulas.has(i));
  // Por qué no se usó la fórmula: no vino, o vino y tiene algo que la app no lee. No es lo mismo pedir el paquete de nuevo.
  const sinTexto = rVar.filter(i => !F.textos.get(i)?.trim());
  const porQueSupuesta = sinTexto.length ? `no está la fórmula ${sinTexto.length === rVar.length ? 'del concepto' : `de ${sinTexto.join(', ')}`}`
    : 'la fórmula del concepto está en el paquete, pero tiene condiciones o cuentas que la app no lee';
  let supuesta = null;
  if (x.tVar.length && rVar.length && x.rBase.length) {
    let conRetroMismoDia = 0;
    const conOtras = [], tomadas = new Set();
    const comparables = [];
    for (const k of b.pm) {
      const imp = b.suma(k, rVar.map(i => x.enLugarDe(k, i) || i)), base = b.suma(k, x.rBase);
      if (!imp || !base) continue;
      const t = vigente(x.tVar, k.leg, k.pago);
      if (t !== null) comparables.push({ k, imp, base, t });
    }
    const escalas = new Map();
    for (const { imp, base, t } of comparables) {
      for (const e of [1, 10, 100, 1000]) if (Math.abs(exacto((base * t.valor) / e / 100 - imp)) <= TOL_SUPUESTA) escalas.set(e, (escalas.get(e) || 0) + 1);
    }
    if (comparables.length && escalas.size) {
      const [e, nEscala] = maxPrimero(escalas.entries(), y => y[1]);
      for (const { k, imp, base, t } of comparables) {
        legs.add(k.leg);
        const esperado = aCentavosPar((base * t.valor) / e / 100);
        const dif = exacto(imp - esperado);
        if (Math.abs(dif) <= TOL_SUPUESTA) continue;
        // Meta4 calcula la ART una vez por fecha de pago: un retroactivo pagado el mismo día con otra imputación y sin
        // ART propia entra en la base de la paga que la liquida (PGI, retroactivo de octubre pagado con noviembre).
        // Lo mismo con una paga anterior del mes que no llevó ART (PGI, julio).
        const con = queCierran(b, k, [...rVar, ...x.totalesVar], idsArt, tomadas, y => b.suma(y, x.rBase), extra => Math.abs(exacto(((base + extra) * t.valor) / e / 100 - imp)) <= TOL_SUPUESTA);
        if (con) { if (con.delMes) conOtras.push(conQueCierra(k, con.otras)); else conRetroMismoDia++; continue; }
        // Pista: un solo concepto de la paga que, sumado a la base supuesta, cierra la cuenta.
        const cierran = [...b.valores(k)].filter(([c, w]) => w && !rVar.includes(c) && !x.rBase.includes(c)
          && Math.abs(exacto(((base + w) * t.valor) / e / 100 - imp)) <= TOL_SUPUESTA).map(([c]) => c).sort(porNumero);
        h(k.leg, 'revisar', `ART variable de la paga ${k.pago}: liquidado ${pesos(imp)}; con lo cargado en Meta4 (${NIVEL_TXT[t.nivel]} ${t.id}: ${porc(t.valor / e)} %) sobre la remuneración imponible ${pesos(base)} daría ${pesos(esperado)} (diferencia ${pesos(dif)}). `
          + `La base es supuesta: ${porQueSupuesta}.`
          + `${cierran.length ? ` La diferencia se cierra si a la base se le suma ${cierran.map(conNombre).join(' o ')}: puede ser parte de la base de la ART de este cliente.` : ''}`,
        { parte: 'Contra lo cargado', concepto: 'ART variable', pago: k.pago, liquidado: centavos(imp), esperado, diferencia: dif, sugerencia: cierran.length ? 'explicado' : null });
      }
      supuesta = { pagas: comparables.length, escala: e };
      notas.push(`ART variable (${rVar.join(', ')}): ${porQueSupuesta}; la base es SUPUESTA (remuneración imponible para contribuciones, ${x.rBase.join(', ')}) y la escala se deduce de las pagas `
        + `(lo cargado guarda el porcentaje multiplicado por ${e}); ${plural(comparables.length, 'paga', 'pagas')}, ${plural(nEscala, 'igual', 'iguales')}`
        + `${conRetroMismoDia ? `; ${plural(conRetroMismoDia, 'paga cierra', 'pagas cierran')} sumando a la base la de otra imputación pagada el mismo día sin ART propia (retroactivo)` : ''}`
        + `${conOtras.length ? `; ${notaDelMes(conOtras)}` : ''}.${sinTexto.length ? ' [FALTA: formulas_vigentes para controlar cada concepto contra su propia base]' : ''}`);
    } else if (comparables.length) {
      notas.push('ART variable: ninguna paga se explica con el porcentaje cargado en Meta4 en ninguna escala; revisar la base de cálculo de la ART de este cliente.');
      h(null, 'revisar', `ART variable: ninguna de las ${plural(comparables.length, 'paga', 'pagas')} se explica con el porcentaje cargado en Meta4 en ninguna escala. Revisar la base de cálculo de la ART de este cliente.`,
        { parte: 'Contra lo cargado', concepto: 'ART variable', quien: 'Sin comparar · ART variable', clave: 'art-variable-sin-escala' });
      fueraDeLegajo.push('ART variable: ninguna paga se explica con el porcentaje cargado en Meta4 (no se pudo recalcular)');
      supuesta = { pagas: 0, escala: null };
    }
  } else if (!formulas.size) {
    const falta = [['el porcentaje en los valores cargados en Meta4', x.tVar], ['el importe liquidado', rVar], ['la remuneración imponible', x.rBase]].filter(([, ok]) => !ok.length).map(([y]) => y);
    notas.push(`ART variable: falta ${falta.join(', ')}.`);
  }
  const porQueNoSePudo = !sinTexto.length ? `${porQueSupuesta}, y ${x.rBase.length ? 'ninguna paga tiene la remuneración imponible y un porcentaje vigente' : 'no se reconoció la remuneración imponible'}` : 'falta la fórmula del concepto o la remuneración imponible';
  const liquidaVariable = liquida([...formulas.keys(), ...x.rVar]);
  if (formulas.size) {
    parte('art_variable', 'ART variable', supuesta || pagasSinRama ? 'con_menos' : 'corrio', `${plural(pagasFormula, 'paga', 'pagas')} por la fórmula de cada concepto`
      + `${pagasSinRama ? `; ${plural(pagasSinRama, 'paga', 'pagas')} sin recalcular (no cierran con la base que se puede calcular y la fórmula tiene otra rama que el paquete no trae)` : ''}${supuesta ? '; otros conceptos, sobre una base supuesta' : ''}`);
  }
  else if (supuesta?.escala) parte('art_variable', 'ART variable', 'con_menos', `${porQueSupuesta}: ${plural(supuesta.pagas, 'paga', 'pagas')} sobre una base supuesta`);
  else if (!liquidaVariable) parte('art_variable', 'ART variable', 'no_aplica', 'no se liquida en el mes');
  else {
    parte('art_variable', 'ART variable', 'no_corrio', !x.tVar.length ? 'el porcentaje no está en los valores cargados en Meta4' : `no se pudo armar la cuenta (${porQueNoSePudo})`);
    if (!supuesta) fueraDeLegajo.push(`ART variable: se liquidó y no se pudo recalcular (${!x.tVar.length ? 'el porcentaje no está en los valores cargados en Meta4' : porQueNoSePudo})`);
  }
  // Quién no tiene ninguna ART en el mes y su sociedad (o su empresa) tiene un valor cargado. Se cuenta en una nota y no
  // cambia el color: puede ser a propósito (AYSA, sociedad 10) y el criterio no está definido.
  const conceptosArt = [...b.nomRl].filter(([, y]) => (R_ART_FIJA_RE.test(y) || R_ART_VARIABLE_RE.test(y)) && !ALICUOTA_RE.test(y)).map(([i]) => i);
  const conArt = new Set(b.pm.filter(k => conceptosArt.some(i => b.val(k, i))).map(k => k.leg));
  const sinArt = new Set(b.pm.filter(k => !conArt.has(k.leg) && [x.tFijo, x.tVar].some(tcods => vigente(tcods, k.leg, k.pago)?.valor)).map(k => k.leg));
  if (sinArt.size) {
    const xs = [...sinArt].sort(porLegajo);
    notas.push(`${plural(xs.length, 'legajo liquidado', 'legajos liquidados')} en el mes sin ninguna ART, ni fija ni variable, y Meta4 tiene valores de ART cargados para su sociedad: `
      + `${xs.slice(0, MAX_PERSISTENTES).join(', ')}${xs.length > MAX_PERSISTENTES ? ` y ${xs.length - MAX_PERSISTENTES} más` : ''}. Este aviso no cambia el color: confirmá si es a propósito.`);
  }
  notas.push(FALTA_CONTRATO_ART);
  return legs;
}

// ── 3. Sindical ─────────────────────────────────────────────────────────────

function sindical({ p, b, period, pa, empresaDe, h, parte, fueraDeLegajo, parametrosCliente, conNombre }) {
  const F = armarFormulas(p);
  const nombrados = new Set();
  const marcados = new Set();            // 'legajo|concepto del valor': la paga guardó un valor distinto del de la tabla
  const sd = sindicatos({ p, b, empresaDe });

  // De qué tabla sale primero el valor, por legajo (parámetro del cliente; por defecto, el sindicato).
  const ordenDe = (leg) => {
    const convenioPrimero = p.usarParam(PARAM_PRECEDENCIA, parametrosCliente, leg, period) === true;
    return convenioPrimero ? ['convenio', 'sindicato'] : ['sindicato', 'convenio'];
  };

  const t1 = sindicalTabla({ p, b, period, pa, empresaDe, h, F, sd, nombrados, marcados, ordenDe, fueraDeLegajo, conNombre });
  const t2 = sindicalLiquidados({ p, b, h, F, sd, nombrados, marcados, conNombre });
  // La aclaración de qué mira y qué no mira la comparación queda al final de todo.
  const cierre = t1.cierre ? [t1.cierre] : [];
  // Si no aplica, no se dice que faltan las tablas ni que hay que pedir otro paquete: no hay nada que comparar.
  const noAplica = hayConvenios(p) && haySindicatos(p) ? null : sindicalNoAplica(p);
  const notas = noAplica ? [`${noAplica.charAt(0).toUpperCase()}${noAplica.slice(1)}.`, ...t2.notas]
    : [...t1.notas, ...t2.notas, ...sd.notas(parametrosCliente), ...cierre];

  // Estado de la parte: con conceptos sindicales liquidados y sin las tablas de convenio, no corrió.
  const liquidaSindical = [...b.nomRl].some(([i, n]) => b.liquidadoEnMes.has(i) && esAporteSindical(n));
  const pagas = t1.pagas + t2.pagas;
  if (!liquidaSindical && !pagas) parte('sindical', 'Aportes y contribuciones sindicales', 'no_aplica', 'no se liquidó ningún concepto sindical en el mes');
  else if (!hayConvenios(p)) {
    parte('sindical', 'Aportes y contribuciones sindicales', pagas ? 'con_menos' : 'no_corrio', 'el paquete no trae los valores por convenio (val_convenio, hist_convenios)');
    fueraDeLegajo.push('los aportes sindicales liquidados no se recalcularon contra el convenio: el paquete no trae val_convenio o hist_convenios');
  } else if (!F.textos.size) {
    parte('sindical', 'Aportes y contribuciones sindicales', 'no_corrio', 'el paquete no trae las fórmulas vigentes (formulas_vigentes)');
    fueraDeLegajo.push('los aportes sindicales liquidados no se recalcularon: el paquete no trae las fórmulas vigentes');
  } else {
    parte('sindical', 'Aportes y contribuciones sindicales', sd.hay ? 'corrio' : 'con_menos',
      `${plural(pagas, 'paga comparada', 'pagas comparadas')}${sd.hay ? '' : '; sin los valores por sindicato (val_sindicato, hist_sindicato)'}`);
  }
  return { legs: new Set([...t1.legs, ...t2.legs]), notas, pagas, marcados };
}

/**
 * Las tablas por sindicato (val_sindicato y hist_sindicato): los valores por
 * sindicato y concepto, y el sindicato VIGENTE de cada legajo a la fecha de
 * pago (uno ya cerrado no vale, salvo en una baja). Si falta alguna de las dos, nada se usa.
 */
function sindicatos({ p, b, empresaDe }) {
  const hay = haySindicatos(p);
  const ilegibles = [];
  const val = new Map();
  if (hay) leerValores(p, b, 'val_sindicato', 'ID_SINDICATO', 'sindicato', val, ilegibles);
  const hist = hay ? leerHistoria(p, 'hist_sindicato', 'ID_SINDICATO') : new Map();
  // En una baja que se paga después del egreso el sindicato se cierra el mismo día que el convenio: ahí vale el último, igual que el convenio.
  const deConvenio = hay && tablaUsable(p, 'hist_convenios') ? leerHistoria(p, 'hist_convenios', 'ID_CONVENIO') : new Map();
  const cache = new Map();
  const de = (k) => {
    const kk = `${k.leg}|${k.pago}`;
    if (!cache.has(kk)) {
      const { sociedad } = empresaDe(k.leg, k.pago), { id, vigente, hasta } = convenioAFecha(hist.get(k.leg), k.pago, sociedad);
      const conv = vigente ? null : convenioAFecha(deConvenio.get(k.leg), k.pago, sociedad);
      cache.set(kk, id && (vigente || (conv.id !== null && !conv.vigente && conv.hasta === hasta)) ? id : null);
    }
    return cache.get(kk);
  };
  const valor = (r, k) => {
    const s = de(k);
    return s ? valorVigente(val.get(r) || [], { sindicato: s }, k.pago) : null;
  };
  const notas = (parametrosCliente) => {
    if (!hay) return ['El paquete no trae los valores por sindicato (val_sindicato, hist_sindicato): el valor sindical sale sólo del convenio del legajo. Pedir un paquete nuevo.'];
    const porSd = new Map();
    for (const k of b.pm) sumarSet(porSd, de(k), k.leg);
    const con = new Set([...porSd].filter(([s]) => s !== null).flatMap(([, v]) => [...v]));
    const sin = [...(porSd.get(null) || [])].filter(l => !con.has(l)).length;
    const detalle = [...porSd].filter(([s]) => s !== null).sort((y, z) => String(y[0]).localeCompare(String(z[0]))).map(([s, v]) => `${s}: ${v.size}`).join('; ');
    const alReves = (parametrosCliente || []).some(pc => pc.nombre === PARAM_PRECEDENCIA);
    const out = [`Valores por sindicato: de ${plural(new Set(b.pm.map(k => k.leg)).size, 'legajo', 'legajos')} con pago en el mes, ${con.size} con sindicato vigente a la fecha de pago, o el último que tuvo si es una baja${con.size ? ` (${detalle})` : ''} y ${sin} sin sindicato vigente. `
      + (alReves
        ? 'El valor de un concepto sindical se toma primero del convenio del legajo y, si ahí no hay un valor vigente, de su sindicato (específico del cliente).'
        : 'El valor de un concepto sindical se toma primero del sindicato del legajo y, si ahí no hay un valor vigente, de su convenio (criterio decidido el 05/12/2026 sin Guille, a revisar; se cambia por cliente con el parámetro).')
      + ' Ojo: un legajo cargado en un sindicato "sin sindicato" (por ejemplo el 0) que tiene el porcentaje en cero puede dar una diferencia que no es tal.'];
    if (ilegibles.length) {
      out.push(`${plural(ilegibles.length, 'fila', 'filas')} de los valores por sindicato con el concepto o el valor vacío o ilegible (no se usan): `
        + `${ilegibles.slice(0, MAX_ILEGIBLES).map(y => `concepto ${y.concepto}, sindicato ${y.id} (dice "${y.dice}")`).join('; ')}${ilegibles.length > MAX_ILEGIBLES ? ` y ${ilegibles.length - MAX_ILEGIBLES} más` : ''}.`);
    }
    return out;
  };
  return { hay, val, de, valor, notas };
}

/**
 * Primera pasada: desde la tabla de valores por convenio. Cada valor sindical
 * de la tabla → los conceptos liquidados que lo usan en su fórmula → cada paga
 * recalculada con el valor del sindicato o del convenio del legajo.
 */
function sindicalTabla({ p, b, period, pa, empresaDe, h, F, sd, nombrados, marcados, ordenDe, fueraDeLegajo, conNombre }) {
  const legs = new Set();
  if (!hayConvenios(p)) {
    return { legs, pagas: 0, cierre: null,
      notas: ['El paquete no trae los valores por convenio (val_convenio, hist_convenios): pedir un paquete nuevo. Los porcentajes sindicales se controlan sólo por cambios.'] };
  }
  const ilegibles = [];
  const val = new Map();
  leerValores(p, b, 'val_convenio', 'ID_CONVENIO', 'convenio', val, ilegibles);
  const sind = new Map([...val].filter(([, f]) => SINDICAL_RE.test(f[0].nombre) && !NO_SINDICAL_RE.test(f[0].nombre)));
  const hist = leerHistoria(p, 'hist_convenios', 'ID_CONVENIO');
  const pm = b.pm;
  // Convenio de cada paga del mes y de las imputadas al mes y al anterior (para ver cambios de un mes al otro).
  const enJuego = new Set([...pm, ...b.pagas.filter(k => [period, pa].includes(k.imput.slice(0, 7)))]);
  const convPaga = new Map();
  const cerrado = new Set();
  for (const k of enJuego) {
    const { id, vigente } = convenioAFecha(hist.get(k.leg), k.pago, empresaDe(k.leg, k.pago).sociedad);
    convPaga.set(k, id);
    if (id !== null && !vigente && k.pago.slice(0, 7) === period) cerrado.add(k.leg);
  }
  const legsConv = new Map();            // convenio → legajos con pago en el mes
  for (const k of pm) sumarSet(legsConv, convPaga.get(k), k.leg);
  const conSind = new Set([...sind.values()].flatMap(f => f.map(y => y.id)));   // convenios con algún valor sindical

  /** Fila de la tabla que da el valor del concepto r para la paga: la del sindicato vigente del legajo o la de su convenio, en el orden del cliente. */
  /** La paga vista a su fecha de imputación (convenio y valores de ese día), para los fijos "valor menos lo ya pagado". */
  const imputadas = new Map();
  const convImput = new Map();           // paga vista a su imputación → convenio a esa fecha (aparte de convPaga)
  const alImputar = (k) => {
    if (!imputadas.has(k)) {
      const kI = { leg: k.leg, pago: k.imput, imput: k.imput };
      convImput.set(kI, convenioAFecha(hist.get(k.leg), k.imput, empresaDe(k.leg, k.imput).sociedad).id);
      imputadas.set(k, kI);
    }
    return imputadas.get(k);
  };
  const convDe = (k) => (convImput.has(k) ? convImput.get(k) : convPaga.get(k));
  const valorDe = (r, k) => {
    for (const nivel of sd.hay ? ordenDe(k.leg) : ['convenio']) {
      const cv = convDe(k);
      const t = nivel === 'sindicato' ? sd.valor(r, k) : (cv !== null && cv !== undefined ? valorVigente(sind.get(r), { convenio: cv }, k.pago) : null);
      if (t !== null) return t;
    }
    return null;
  };

  const notas = [];
  const sinUso = [];
  if (ilegibles.length) {
    notas.push(`${plural(ilegibles.length, 'fila', 'filas')} de los valores por convenio con el concepto o el valor vacío o ilegible (no se usan): `
      + `${ilegibles.slice(0, MAX_ILEGIBLES).map(y => `concepto ${y.concepto}, convenio ${y.id} (dice "${y.dice}")`).join('; ')}${ilegibles.length > MAX_ILEGIBLES ? ` y ${ilegibles.length - MAX_ILEGIBLES} más` : ''}.`);
  }
  if (cerrado.size) notas.push(`${plural(cerrado.size, 'legajo', 'legajos')} con pago en el mes posterior al cierre de su convenio (bajas): se toma el último convenio que tuvieron.`);
  if (legsConv.has(null)) notas.push(`${plural(legsConv.get(null).size, 'legajo', 'legajos')} con pago en el mes no ${legsConv.get(null).size === 1 ? 'tiene' : 'tienen'} convenio vigente a la fecha de pago.`);
  for (const cv of [...legsConv.keys()].filter(y => y !== null && !conSind.has(y)).sort()) {
    notas.push(`Convenio ${cv} (${plural(legsConv.get(cv).size, 'legajo', 'legajos')} con pago en el mes): no tiene valores sindicales en la tabla de convenios.`);
  }
  if (!sind.size) {
    notas.push('La tabla de convenios no tiene conceptos sindicales (se reconocen por el nombre).');
    return { legs, notas, pagas: 0, cierre: null };
  }
  if (!F.textos.size) {
    notas.push('[FALTA: formulas_vigentes; sin la fórmula de cada concepto no se sabe cuál liquida cada valor de la tabla de convenios]');
    return { legs, notas, pagas: 0, cierre: null };
  }
  let nTotal = 0;
  const sinConv = new Set();
  const sinSind = new Map();             // convenio sin valores sindicales → pagas que no se compararon
  for (const r of [...sind.keys()].sort(porNumero)) {
    const nomR = `${sind.get(r)[0].nombre} (${r})`;
    // Conceptos liquidados en el mes cuya fórmula usa el valor de la tabla (#r o @r).
    const usaR = new RegExp(`[#@]${r}(?!\\d)`);
    const usan = [...F.textos].filter(([i, t]) => i !== r && usaR.test(t) && b.liquidadoEnMes.has(i)).map(([i]) => i).sort(porNumero);
    if (!usan.length) { sinUso.push(nomR); continue; }
    const formulas = new Map([...F.sobre(new Set([r]), true)].filter(([i]) => usan.includes(i)).sort((y, z) => porNumero(y[0], z[0])));
    for (const i of usan) nombrados.add(i);
    const otros = usan.filter(i => !formulas.has(i));
    if (otros.length) {
      notas.push(`${nomR}: lo usan en su fórmula ${otros.map(conNombre).join(', ')}, pero la fórmula tiene condiciones o cuentas que no son "base por valor dividido divisor" ni "valor fijo": no se recalcularon.`);
    }
    // Aviso parcial (Guille 04/12, cuota solidaria): si la fórmula dice "si #r = 1 entonces valor = 0" (r es un
    // indicador de excepción), el concepto no se recalcula, pero liquidarlo con la excepción vigente es un hallazgo.
    const excepcion = new RegExp(`si[ \\t]+[#@]${r}[ \\t]*=[ \\t]*1[ \\t]+entonces[ \\t]+valor[ \\t]*=[ \\t]*0(?![\\d.,])`, 'i');
    for (const i of otros) {
      if (!excepcion.test(F.textos.get(i))) continue;
      let nExc = 0;
      for (const k of pm) {
        const imp = b.val(k, i);
        if (!imp) continue;
        const t = valorDe(r, k);
        if (t === null || t.valor !== 1 || !estaVigente(t, k.pago)) continue;
        nExc++;
        h(k.leg, 'revisar', `${conNombre(i)} de la paga ${k.pago}: liquidado ${pesos(imp)} con la excepción ${nomR} vigente en el ${NIVEL_TXT[t.nivel]} ${t.id} del legajo (valores ${t.nivel === 'convenio' ? 'por convenio' : 'por sindicato'} de Meta4, desde ${t.desde || 'sin fecha'}): por su fórmula no correspondía.`,
          { parte: 'Sindical', concepto: conNombre(i), pago: k.pago, liquidado: centavos(imp), esperado: 0, diferencia: imp });
        legs.add(k.leg);
      }
      notas.push(`${conNombre(i)}: con la excepción ${nomR} vigente en el convenio del legajo no se liquida; ${plural(nExc, 'paga del mes liquidada', 'pagas del mes liquidadas')} con la excepción vigente (el importe no se recalcula).`);
    }
    for (const [i, { sumandos, ramas, divisor, restaAcum }] of formulas) {
      const nom = conNombre(i);
      const base = sumandos ? ramasTxt(ramas) : '';
      const faltan = [...new Set((ramas || []).filter(Boolean).flat().map(([, cod]) => cod).filter(cod => !b.conColumna(cod)))].sort(porNumero);
      if (faltan.length) {
        notas.push(`${nom}: su fórmula usa la base ${base} y ${faltan.join(', ')} no está en el acumulado: no se controló.`);
        continue;
      }
      let n = 0, nOk = 0, sinRama = 0, nAcum = 0;
      const sinValor = new Map();        // 'legajo|convenio' → importes sin valor en la tabla
      const usadosTabla = new Map();     // convenio (o "sindicato X") → valores usados
      for (const k of pm) {
        const liq = b.val(k, i);
        if (!liq) continue;                  // no liquidado en la paga: no se compara
        // Valor fijo que la fórmula liquida como "valor menos lo ya pagado": se compara lo pagado imputado al mes
        // (hasta esta paga) contra el valor vigente en el mes imputado, con el convenio de ese mes.
        const acum = restaAcum && !sumandos;
        const kv = acum ? alImputar(k) : k;
        const imp = acum ? sumar(b.pagas.filter(y => y.leg === k.leg && y.imput.slice(0, 7) === k.imput.slice(0, 7) && y.pago <= k.pago).map(y => b.val(y, i) || 0)) : liq;
        if (acum && k.imput.slice(0, 7) !== k.pago.slice(0, 7)) nAcum++;
        const cv = convDe(kv);
        const t = valorDe(r, kv);
        if (t === null) {
          if (cv === null) { sinConv.add(k); continue; }
          if (!conSind.has(cv)) { sumarSet(sinSind, cv, k); continue; }
          legs.add(k.leg);
          agregar(sinValor, `${k.leg}|${cv}`, liq);
          continue;
        }
        legs.add(k.leg);
        n++;
        sumarSet(usadosTabla, t.nivel === 'convenio' ? cv : `sindicato ${t.id}`, t.valor);
        const cr = sumandos ? porRamas(b, k, ramas, imp, (y) => aCentavosPar((y * t.valor) / divisor)) : null;
        if (cr?.sinCalcular) { n--; sinRama++; continue; }
        const bs = cr ? cr.bs : null;
        const esperado = cr ? cr.esperado : aCentavosPar(t.valor);
        const cuenta = sumandos
          ? `base ${cr.base} = ${pesos(bs)}, por ${porc(t.valor)} de la tabla ${deTabla(t)} (desde ${t.desde || 'sin fecha'}), dividido ${divisor}`
          : `el valor fijo de la tabla ${deTabla(t)}, desde ${t.desde || 'sin fecha'}`;
        const dif = exacto(imp - esperado);
        if (Math.abs(dif) <= TOL) { nOk++; continue; }
        const guardado = b.val(k, r);
        const distinto = !!guardado && guardado !== t.valor;
        if (distinto) marcados.add(`${k.leg}|${r}`);
        const extra = { parte: 'Sindical', concepto: nom, pago: k.pago, liquidado: centavos(imp), esperado, diferencia: dif };
        const conGuardado = distinto && sumandos ? aCentavosPar((bs * guardado) / divisor) : null;
        if (conGuardado !== null && Math.abs(exacto(imp - conGuardado)) <= TOL) {
          // La paga guardó otro valor y el importe cierra exacto con ese: no se afirma que "daría" otra cosa.
          const pista = !sd.hay ? 'El valor guardado puede venir de los valores por sindicato, que el paquete no trae: confirmar cuál corresponde.'
            : t.nivel === 'sindicato' ? 'Confirmar cuál corresponde.'
              : sd.valor(r, k) !== null ? `Por el parámetro del cliente se tomó el valor del convenio y no el del sindicato ${sd.de(k)} del legajo, que dice ${porc(sd.valor(r, k).valor)}: confirmar cuál corresponde.`
              : sd.de(k) === null ? 'El legajo no tiene sindicato vigente a la fecha de pago, así que se tomó el valor del convenio: confirmar cuál corresponde.'
                : `El sindicato ${sd.de(k)} del legajo no tiene valor vigente de ese concepto, así que se tomó el del convenio: confirmar cuál corresponde.`;
          h(k.leg, 'revisar', `${nom} de la paga ${k.pago}: liquidado ${pesos(imp)} con ${nomR} = ${porc(guardado)} guardado en la paga (base ${cr.base} = ${pesos(bs)}, dividido ${divisor}: cierra exacto); `
            + `la tabla ${deTabla(t)} dice ${porc(t.valor)} (desde ${t.desde || 'sin fecha'}), y con ese valor serían ${pesos(esperado)} (diferencia ${pesos(dif)}). ${pista}`, extra);
          continue;
        }
        const queSePago = acum ? `con lo ya pagado imputado a ${k.imput.slice(0, 7)} suma ${pesos(imp)} (la fórmula liquida el valor menos lo ya pagado; esta paga, ${pesos(liq)})` : `liquidado ${pesos(imp)}`;
        h(k.leg, 'revisar', `${nom} de la paga ${k.pago}: ${queSePago}; por su fórmula de Meta4 con ${nomR} (${cuenta}${acum ? `, vigente al ${k.imput}` : ''}) daría ${pesos(esperado)} (diferencia ${pesos(dif)}).`
          + `${distinto ? ` La liquidación guardó ${porc(guardado)} en el concepto ${r} para esta paga.` : ''}`, extra);
      }
      for (const [kk, imps] of [...sinValor].sort((y, z) => porLegajo(y[0], z[0]))) {
        const corte = kk.lastIndexOf('|');
        const total = exacto(imps.reduce((s, y) => s + y, 0));
        h(kk.slice(0, corte), 'revisar', `${nom}: liquidado ${pesos(total)} en ${plural(imps.length, 'paga', 'pagas')} del mes y el convenio ${kk.slice(corte + 1)} del legajo no tiene valor de ${nomR} en la tabla de convenios de Meta4 a la fecha de pago`
          + `${sd.hay ? ' (tampoco su sindicato en los valores por sindicato)' : ''}.`, { parte: 'Sindical', concepto: nom, liquidado: centavos(total), diferencia: total });
      }
      nTotal += n;
      const detalleUsados = [...usadosTabla].sort((y, z) => String(y[0]).localeCompare(String(z[0]))).map(([cv, vs]) => `${cv}: ${[...vs].sort((y, z) => y - z).map(porc).join(' o ')}`).join('; ') || '?';
      notas.push(`${nom}: ${plural(n, 'paga', 'pagas')} contra su fórmula de Meta4 (${sumandos ? `base ${base}, dividido ${divisor}` : 'valor fijo'}) y el valor de ${nomR} del `
        + `${[...usadosTabla.keys()].some(y => String(y).startsWith('sindicato ')) ? 'sindicato o del convenio' : 'convenio'} del legajo (${detalleUsados}); ${plural(nOk, 'igual', 'iguales')}`
        + `${sinValor.size ? `; ${plural(sinValor.size, 'legajo', 'legajos')} con el concepto liquidado y sin valor en la tabla para su convenio` : ''}`
        + `${sinRama ? `; ${plural(sinRama, 'paga no se recalculó', 'pagas no se recalcularon')}: no cierran con la base que se puede calcular y la fórmula tiene otra rama con términos que el paquete no trae` : ''}`
        + `${restaAcum && !sumandos ? `. La fórmula liquida el valor menos lo ya pagado: se compara lo pagado con cada imputación contra el valor vigente en el mes imputado${nAcum ? ` (${plural(nAcum, 'paga', 'pagas')} de un mes anterior: ajuste retroactivo)` : ''}` : ''}.`);

      // Cambio del valor de un mes al otro en un convenio, visto en lo LIQUIDADO (el valor que la liquidación guardó
      // en el concepto de la tabla, o el importe si la fórmula es un valor fijo) y confirmado o no por la tabla.
      if (sumandos && !b.conColumna(r)) continue;
      const vals = new Map();            // 'convenio|mes' → Map(legajo → valor)
      const convenios = new Set();
      for (const k of [...convPaga.keys()].sort((y, z) => y.pago.localeCompare(z.pago) || y.imput.localeCompare(z.imput) || porLegajo(y.leg, z.leg))) {
        const mes = k.imput.slice(0, 7), cv = convPaga.get(k);
        if (![period, pa].includes(mes) || !b.val(k, i) || !conSind.has(cv)) continue;
        const v = sumandos ? b.val(k, r) : b.val(k, i);
        if (!v) continue;
        const kk = `${cv}|${mes}`;
        if (!vals.has(kk)) vals.set(kk, new Map());
        vals.get(kk).set(k.leg, v);
        convenios.add(cv);
      }
      for (const cv of [...convenios].sort()) {
        const act = vals.get(`${cv}|${period}`), ant = vals.get(`${cv}|${pa}`);
        if (!act?.size || !ant?.size) continue;
        const { valor: mAct, parte: sAct } = moda(act);
        const { valor: mAnt, parte: sAnt } = moda(ant);
        if (mAct === mAnt || sAct < MODA_MINIMA || sAnt < MODA_MINIMA) continue;
        const fmt = sumandos ? porc : pesos;
        const nCamb = [...act].filter(([l, v]) => ant.has(l) && ant.get(l) !== v).length;
        const t = valorVigente(sind.get(r), { convenio: cv }, b.fin);
        const comun = { parte: 'Sindical', concepto: nomR, quien: `Convenio ${cv} · ${nomR}`, clave: `cambio-${r}-${cv}` };
        if (t !== null && Math.abs(exacto(t.valor - mAct)) <= TOL) {
          h(null, 'explicado', `${nomR} del convenio ${cv} pasó de ${fmt(mAnt)} a ${fmt(mAct)} este mes (${plural(nCamb, 'legajo', 'legajos')}, visto en ${nom}): es el valor vigente en la tabla de convenios de Meta4 para el mes (desde ${t.desde || 'sin fecha'}).`, comun);
        } else if (h(null, 'revisar', `${nomR} del convenio ${cv} pasó de ${fmt(mAnt)} a ${fmt(mAct)} este mes (${plural(nCamb, 'legajo', 'legajos')}, visto en ${nom})`
          + `${t !== null ? `; la tabla de convenios de Meta4 dice ${fmt(t.valor)} para el mes` : '; el convenio no tiene valor vigente en la tabla'}. Confirmar que es el valor vigente.`, comun)) {
          fueraDeLegajo.push(`${nomR} del convenio ${cv} cambió para todos y la tabla de convenios no lo confirma`);
        }
      }
    }
  }
  if (sinUso.length) notas.push(`Valores sindicales de la tabla que ningún concepto liquidado en el mes usa en su fórmula: ${sinUso.join('; ')}.`);
  if (sinConv.size) {
    const nLegs = new Set([...sinConv].map(k => k.leg)).size;
    h(null, 'revisar', `${plural(sinConv.size, 'paga', 'pagas')} con conceptos sindicales liquidados de ${plural(nLegs, 'legajo', 'legajos')} sin convenio vigente a la fecha de pago: no se compararon.`,
      { parte: 'Sindical', quien: 'Sin comparar · legajos sin convenio', clave: 'sin-convenio' });
    fueraDeLegajo.push(`${plural(sinConv.size, 'paga', 'pagas')} con conceptos sindicales de ${plural(nLegs, 'legajo', 'legajos')} sin convenio vigente (sin comparar)`);
  }
  for (const [cv, ks] of [...sinSind].sort((y, z) => String(y[0]).localeCompare(String(z[0])))) {
    notas.push(`Convenio ${cv}: ${plural(ks.size, 'paga', 'pagas')} de ${plural(new Set([...ks].map(k => k.leg)).size, 'legajo', 'legajos')} con conceptos sindicales liquidados que no se compararon (el convenio no tiene valores sindicales en la tabla).`);
  }
  const cierre = 'Compara lo liquidado contra la tabla de convenios de Meta4: NO valida que la tabla tenga el valor del convenio colectivo, ni si al legajo le correspondía el concepto '
    + '(la afiliación no se evalúa: sólo se miran las pagas donde el concepto se liquidó).';
  return { legs, notas, pagas: nTotal, cierre };
}

/**
 * Segunda pasada, desde lo liquidado: conceptos con nombre sindical liquidados
 * en el mes que la primera no nombró. Si la fórmula tiene el porcentaje escrito
 * como número se recalcula; si el valor que usa está sólo en los valores por
 * sindicato, se recalcula con el del sindicato del legajo; si no, va una línea
 * a la nota con por qué no se comparó.
 */
function sindicalLiquidados({ p, b, h, F, sd, nombrados, marcados, conNombre }) {
  const pm = b.pm;
  const conNumero = F.conNumero();
  const enTabla = new Map();
  if (tablaUsable(p, 'val_convenio')) leerValores(p, b, 'val_convenio', 'ID_CONVENIO', 'convenio', enTabla, []);
  const notas = [], legs = new Set();
  const noAporte = [], sueltos = [], repartos = [];
  let nTotal = 0;
  for (const [i, nombre] of [...b.nomRl].sort((y, z) => porNumero(y[0], z[0]))) {
    if (!SINDICAL_LIQ_RE.test(nombre) || NO_SINDICAL_RE.test(nombre)) continue;
    const ks = pm.filter(k => b.val(k, i));
    if (!ks.length) continue;
    const nom = `${nombre} (${i})`;
    if (NO_APORTE_RE.test(nombre)) { noAporte.push(nom); continue; }
    if (nombrados.has(i)) continue;
    const total = exacto(ks.reduce((s, k) => s + b.val(k, i), 0));
    const cuanto = `${plural(ks.length, 'paga', 'pagas')} de ${plural(new Set(ks.map(k => k.leg)).size, 'legajo', 'legajos')}, ${pesos(total)} en el mes`;
    const texto = F.textos.get(i) || '';
    const forma = F.formas.get(i);
    if (!F.textos.size) { sueltos.push(`${nom}: ${cuanto}; no se comparó: [FALTA: formulas_vigentes, la fórmula del concepto].`); continue; }
    if (!texto.trim()) { sueltos.push(`${nom}: ${cuanto}; no se comparó: el concepto no tiene fórmula vigente en el paquete.`); continue; }
    if (conNumero.has(i)) {
      const { ramas, pct, divisor } = conNumero.get(i);
      const base = ramasTxt(ramas);
      const faltan = [...new Set(ramas.filter(Boolean).flat().map(([, cod]) => cod).filter(cod => !b.conColumna(cod)))].sort(porNumero);
      if (faltan.length) {
        sueltos.push(`${nom}: ${cuanto}; no se comparó: su fórmula tiene el % escrito (${porc(pct)}) sobre la base ${base}, y ${faltan.join(', ')} no está en el acumulado.`);
        continue;
      }
      let nOk = 0, sinRama = 0;
      for (const k of ks) {
        const imp = b.val(k, i);
        const { bs, esperado, dif, base: rama, sinCalcular } = porRamas(b, k, ramas, imp, (y) => aCentavosPar((y * pct) / divisor));
        if (sinCalcular) { sinRama++; continue; }
        legs.add(k.leg);
        if (Math.abs(dif) > TOL) {
          h(k.leg, 'revisar', `${nom} de la paga ${k.pago}: liquidado ${pesos(imp)}; por su fórmula de Meta4, que tiene el % escrito (base ${rama} = ${pesos(bs)}, por ${porc(pct)}, dividido ${divisor}), daría ${pesos(esperado)} (diferencia ${pesos(dif)}).`,
            { parte: 'Sindical', concepto: nom, pago: k.pago, liquidado: centavos(imp), esperado, diferencia: dif });
        } else nOk++;
      }
      nTotal += ks.length - sinRama;
      notas.push(`${nom}: ${plural(ks.length - sinRama, 'paga', 'pagas')} contra su fórmula de Meta4, que tiene el % escrito (base ${base}, por ${porc(pct)}, dividido ${divisor}; no hay tabla contra la que mirar ese ${porc(pct)}); ${plural(nOk, 'igual', 'iguales')}`
        + `${sinRama ? `; ${plural(sinRama, 'paga no se recalculó', 'pagas no se recalcularon')}: no cierran con la base que se puede calcular y la fórmula tiene otra rama con términos que el paquete no trae` : ''}.`);
      continue;
    }
    const partesSuma = new Set(forma.suma.flatMap(z => todas(/[#@](\d+)/g, z).map(m => num(m[1]))));
    if (forma.suma.length && !forma.lineaBaseOValor && [...partesSuma].some(y => SINDICAL_LIQ_RE.test(b.nombre(y)) && !NO_APORTE_RE.test(b.nombre(y)))) {
      repartos.push(`${nom} ${plural(ks.length, 'paga', 'pagas')}, ${pesos(total)}`);
      continue;
    }
    const r = forma.valorQueUsa;
    if (r === null) {
      sueltos.push(`${nom}: ${cuanto}; no se comparó: fórmula no evaluable (tiene condiciones o cuentas que el control no recalcula).`);
    } else if (enTabla.has(r)) {
      sueltos.push(`${nom}: ${cuanto}; no se comparó: el valor que usa su fórmula (${b.nombre(r) || '?'}, ${r}) está en la tabla de convenios pero su nombre no se reconoce como sindical.`);
    } else if (sd.hay && sd.val.get(r)?.length) {
      // El valor no está en la tabla de convenios pero sí en los valores por sindicato: se compara con el del sindicato de cada legajo.
      const res = sindicalPorSindicato({ b, h, F, sd, marcados, i, r, ks, legs, conNombre });
      if (res.pagas === null) sueltos.push(res.nota);
      else { nTotal += res.pagas; notas.push(res.nota); }
    } else {
      sueltos.push(`${nom}: ${cuanto}; no se comparó: el valor que usa su fórmula (${b.nombre(r) || '?'}, ${r}) `
        + `${sd.hay && tablaUsable(p, 'val_convenio') ? 'no está en la tabla de convenios ni en los valores por sindicato'
          : tablaUsable(p, 'val_convenio') ? 'no está en la tabla de convenios' : 'no se puede buscar porque el paquete no trae la tabla de convenios'}.`);
    }
  }
  if (sueltos.length) notas.push(`Liquidados en el mes con nombre sindical que la tabla de convenios no cubre (no son alertas: no hay contra qué compararlos): ${sueltos.join(' ')}`);
  if (repartos.length) notas.push(`Repartos por sindicato (su fórmula sólo suma conceptos sindicales, que se miran por separado; no se comparan aparte): ${repartos.join('; ')}.`);
  if (noAporte.length) notas.push(`Liquidados con nombre o sigla sindical que no se toman como aporte (porcentajes, totales, marcas, topes, datos de Ganancias, haberes u obra social): ${noAporte.join('; ')}.`);
  return { legs, notas, pagas: nTotal };
}

/**
 * El concepto liquidado `i`, cuya fórmula usa el valor `r` que está sólo en los
 * valores por sindicato, contra su fórmula con el valor del sindicato vigente
 * de cada legajo. Un legajo sin sindicato vigente, o en un sindicato que no
 * tiene ninguna fila de `r`, se cuenta en la nota; uno cuyo sindicato tiene
 * filas de `r` pero ninguna vigente a la fecha de pago es alerta.
 */
function sindicalPorSindicato({ b, h, F, sd, marcados, i, r, ks, legs, conNombre }) {
  const nom = conNombre(i);
  const filasR = sd.val.get(r);
  const nomR = `${filasR[0].nombre || b.nombre(r) || '?'} (${r})`;
  const total = exacto(ks.reduce((s, k) => s + b.val(k, i), 0));
  const cuanto = `${plural(ks.length, 'paga', 'pagas')} de ${plural(new Set(ks.map(k => k.leg)).size, 'legajo', 'legajos')}, ${pesos(total)} en el mes`;
  const f = F.sobre(new Set([r]), true).get(i);
  if (!f) return { pagas: null, nota: `${nom}: ${cuanto}; no se comparó: el valor que usa su fórmula (${nomR}) está en los valores por sindicato, pero la fórmula tiene condiciones o cuentas que el control no recalcula.` };
  const { sumandos, ramas, divisor, restaAcum } = f;
  const acum = restaAcum && !sumandos;
  const base = sumandos ? ramasTxt(ramas) : '';
  const faltan = [...new Set((ramas || []).filter(Boolean).flat().map(([, cod]) => cod).filter(cod => !b.conColumna(cod)))].sort(porNumero);
  if (faltan.length) return { pagas: null, nota: `${nom}: ${cuanto}; no se comparó: su fórmula usa la base ${base} y ${faltan.join(', ')} no está en el acumulado.` };
  let n = 0, nOk = 0, sinRama = 0;
  const usados = new Map();              // sindicato → valores usados
  const sinSd = new Set(), sinFilas = new Map(), vencidas = new Map();
  for (const k of ks) {
    const liq = b.val(k, i);
    // "valor menos lo ya pagado": lo pagado con la imputación de la paga contra el valor vigente en el mes imputado.
    const kv = acum ? { leg: k.leg, pago: k.imput, imput: k.imput } : k;
    const imp = acum ? sumar(b.pagas.filter(y => y.leg === k.leg && y.imput.slice(0, 7) === k.imput.slice(0, 7) && y.pago <= k.pago).map(y => b.val(y, i) || 0)) : liq;
    const sLeg = sd.de(kv);
    const t = sd.valor(r, kv);
    if (t === null) {
      if (sLeg === null) sinSd.add(k);
      else if (!filasR.some(y => y.id === sLeg)) sumarSet(sinFilas, sLeg, k);
      else agregar(vencidas, `${k.leg}|${sLeg}`, liq);
      continue;
    }
    legs.add(k.leg);
    n++;
    sumarSet(usados, t.id, t.valor);
    const cr = sumandos ? porRamas(b, k, ramas, imp, (y) => aCentavosPar((y * t.valor) / divisor)) : null;
    if (cr?.sinCalcular) { n--; sinRama++; continue; }
    const bs = cr ? cr.bs : null;
    const esperado = cr ? cr.esperado : aCentavosPar(t.valor);
    const cuenta = sumandos
      ? `base ${cr.base} = ${pesos(bs)}, por ${porc(t.valor)} de la tabla ${deTabla(t)} (desde ${t.desde || 'sin fecha'}), dividido ${divisor}`
      : `el valor fijo de la tabla ${deTabla(t)}, desde ${t.desde || 'sin fecha'}`;
    const dif = exacto(imp - esperado);
    if (Math.abs(dif) <= TOL) { nOk++; continue; }
    const guardado = b.val(k, r);
    const distinto = !!guardado && guardado !== t.valor;
    if (distinto) marcados.add(`${k.leg}|${r}`);
    h(k.leg, 'revisar', `${nom} de la paga ${k.pago}: liquidado ${pesos(imp)}; por su fórmula de Meta4 con ${nomR} (${cuenta}) daría ${pesos(esperado)} (diferencia ${pesos(dif)}).`
      + `${distinto ? ` La liquidación guardó ${porc(guardado)} en el concepto ${r} para esta paga.` : ''}`,
    { parte: 'Sindical', concepto: nom, pago: k.pago, liquidado: centavos(imp), esperado, diferencia: dif });
  }
  for (const [kk, imps] of [...vencidas].sort((y, z) => porLegajo(y[0], z[0]))) {
    const corte = kk.lastIndexOf('|');
    const sLeg = kk.slice(corte + 1);
    const ult = maxPrimero(filasR.filter(y => y.id === sLeg), y => y.desde || '');
    const suma = exacto(imps.reduce((s, y) => s + y, 0));
    legs.add(kk.slice(0, corte));
    h(kk.slice(0, corte), 'revisar', `${nom}: liquidado ${pesos(suma)} en ${plural(imps.length, 'paga', 'pagas')} del mes y el sindicato ${sLeg} del legajo tiene valores de ${nomR} en Meta4, pero ninguno vigente a la fecha de pago `
      + `(el último, ${porc(ult.valor)}, va del ${ult.desde || '?'} al ${ult.hasta || 'sin fecha de fin'}).`, { parte: 'Sindical', concepto: nom, liquidado: centavos(suma), diferencia: suma });
  }
  const resto = [];
  if (sinSd.size) resto.push(`${plural(sinSd.size, 'paga', 'pagas')} de ${plural(new Set([...sinSd].map(k => k.leg)).size, 'legajo', 'legajos')} sin sindicato vigente a la fecha de pago no se compararon`);
  if (sinFilas.size) {
    const todasKs = [...sinFilas.values()].flatMap(v => [...v]);
    resto.push(`${plural(todasKs.length, 'paga', 'pagas')} de ${plural(new Set(todasKs.map(k => k.leg)).size, 'legajo', 'legajos')} en un sindicato que no tiene ese valor en la tabla `
      + `(${[...sinFilas].sort((y, z) => String(y[0]).localeCompare(String(z[0]))).map(([s, v]) => `${s}: ${v.size}`).join('; ')}) no se compararon`);
  }
  if (sinRama) resto.push(`${plural(sinRama, 'paga no se recalculó', 'pagas no se recalcularon')}: no cierran con la base que se puede calcular y la fórmula tiene otra rama con términos que el paquete no trae`);
  if (vencidas.size) resto.push(`${plural(vencidas.size, 'legajo', 'legajos')} con el concepto liquidado y su sindicato sin valor vigente a la fecha de pago (con alerta)`);
  const detalle = [...usados].sort((y, z) => String(y[0]).localeCompare(String(z[0]))).map(([s, vs]) => `${s}: ${[...vs].sort((y, z) => y - z).map(porc).join(' o ')}`).join('; ') || 'ninguno';
  return { pagas: n, nota: `${nom}: ${plural(n, 'paga', 'pagas')} contra su fórmula de Meta4 (${sumandos ? `base ${base}, dividido ${divisor}` : 'valor fijo'}) y el valor de ${nomR} del sindicato del legajo (${detalle}); ${plural(nOk, 'igual', 'iguales')}`
    + `${resto.map(y => `; ${y}`).join('')}.` };
}

// ── Columnas de la planilla y del CSV ────────────────────────────────────────

const escHtml = (str) => String(str ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const texto = (key, label, band, extra = {}) => ({ key, label, band, cell: f => escHtml(f[key] || '—'), csv: f => f[key] || '', ...extra });
const importe = (key, label, band, extra = {}) => ({ key, label, band, num: true, cell: f => escHtml(fmtNum(f[key])), csv: f => (f[key] === null || f[key] === undefined ? '' : fmtNum(f[key])), ...extra });

/**
 * Las columnas de la planilla. Recibe las tres comunes a todos los controles
 * del paquete (legajo, observación y sugerencia), que arma `columnasDe` de
 * meta4Paquete.js.
 */
export const COLUMNAS_CONTRIBUCIONES = {
  // Sin TOTAL: el mismo importe sale en «Cambios» y en «Contra lo cargado», y se sumaría dos veces.
  [CONTROL_ID]: ({ legajo, obs, sug }) => [legajo,
    texto('parte', 'Qué se miró', 'Contribución', { sub: 'cambios, contra lo cargado, sindical, seguro de vida' }),
    texto('concepto', 'Concepto', 'Contribución'),
    texto('pago', 'Fecha de pago', 'Contribución', { close: true }),
    importe('liquidado', 'Liquidado', 'Importe', { total: false }),
    importe('esperado', 'Esperado', 'Importe', { total: false, sub: 'según lo cargado en el sistema o el mes anterior' }),
    importe('diferencia', 'Diferencia', 'Importe', { total: false, close: true }),
    obs, sug],
};
