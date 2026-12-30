// motivos.js — Junta las diferencias que se repiten, para mirar una vez lo que pasó muchas.
//
// Veintiún legajos con exactamente el mismo porcentaje de más son UN aumento aplicado de un solo lado, no
// veintiún casos. Este módulo busca lo que se repite dentro de cada control y lo devuelve agrupado.
//
// ── Lo que este módulo NO hace ──────────────────────────────────────────────
// · No decide quién tiene diferencia: eso ya lo decidió el control con su tolerancia. Cada adaptador de abajo
//   lee del resultado guardado las mismas filas que cuenta su `summarize`, y tests/motivos.test.js compara la
//   cantidad de casos de los dos lados. Si algún día no coinciden, la pantalla no muestra los motivos.
// · No toca el conteo ni el color del semáforo.
// · No afirma la causa. "Todos con +12,00 %" es un hecho; "falta un aumento" es una pista y se escribe como tal.
//
// ── Cómo agrupa ─────────────────────────────────────────────────────────────
// Dentro del mismo concepto: mismo importe al centavo, o mismo porcentaje (con dos decimales), en 3 casos o más, y en
// más si hay tantos casos parecidos alrededor que 3 iguales pueden ser casualidad (`esCasualidad`). Los controles que no comparan importes se agrupan por el caso
// que informa el propio control ("Transferencia sin CBU"), desde 2: ahí la repetición no es casualidad, es el
// nombre del caso. Se arma primero el grupo más grande, así un mismo aumento no queda partido porque tres de los
// legajos tienen además el mismo sueldo.

import { formatAmount } from '../utils/currency.js';
import { makeLegajoKey } from '../utils/legajo.js';
import { isDiff, toleranceOfResults, withTolerance } from './tolerance.js';
import { NR_CONCEPTS, soloDeUnLadoNr } from './nr.js';
import { soloDeUnLadoBrutos } from './brutos.js';
import { soloDeUnLadoGsPers } from './gsPers.js';
import { ladoUnico } from './cruceDosLados.js';
import { soloDeUnLadoRendVsTabu } from './rendVsTabu.js';
import { soloDeUnLadoRendVsAsiento } from './rendVsAsiento.js';
import { soloDeUnLadoRendXEe } from './rendXEe.js';
import { MOTIVO_LABEL } from './novedadesLiquidacion.js';

/** Desde cuántos casos una coincidencia de importe o de porcentaje se informa como motivo. */
export const MIN_MISMO_VALOR = 3;
/** Desde cuántos casos se junta lo que el control ya nombra igual. */
export const MIN_MISMO_CASO = 2;
/** Dos porcentajes son "el mismo" si difieren en no más que esto (puntos porcentuales): lo que se ve con dos decimales. */
const ANCHO_PCT = 0.01;
/** Un grupo se informa si, repartiendo los mismos casos al azar, se esperaría ver menos de esto: con 1.000 legajos que
 *  varían cada uno lo suyo, tres coinciden en el porcentaje de pura casualidad y no son un motivo. */
const MAX_AZAR = 0.02;
/** Un porcentaje más chico que esto no es "el mismo": son importes casi iguales, y con dos decimales todos dan 0,0 %. */
const MIN_PCT = 0.1;
/** Alrededor de un porcentaje, qué tan lejos se mira (puntos) para saber cuántos casos hay por la zona. */
const RADIO_PCT = 1;
/** Un par de importes sin diferencia de centavos no explica por qué el control marcó al legajo. Sólo elige el texto. */
const REDONDEO_PAR = 0.005;
/** El mismo redondeo con que Netos decide si un legajo topeó (su REDONDEO_EPS). */
const REDONDEO_TOPE = 0.01;

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const centavos = (v) => Math.round(v * 100) / 100;

// ── El agrupador ────────────────────────────────────────────────────────────

/**
 * @typedef {object} Caso  Una diferencia de una unidad (un legajo, un centro de costo) en un concepto.
 * @property {string} key       la clave de la unidad, ya normalizada
 * @property {string} id        cómo se muestra (el número de legajo tal como vino)
 * @property {string} [nombre]
 * @property {string} [concepto]
 * @property {number|null} [a]  los dos importes comparados; la diferencia es a − b
 * @property {number|null} [b]
 * @property {number|null} [dif]  la diferencia que calculó el control, cuando existe aunque un lado no traiga dato
 * @property {string|null} [caso]  lo que el control ya sabe decir de este caso; si está, manda sobre los importes
 * @property {string} [detalle]    el texto completo de la fila, para mostrarlo cuando no hay importes
 */

/**
 * @param {Caso[]} casos
 * @returns {{ motivos: object[], sueltos: Caso[], unidades: number, unidadesSueltas: number }}
 */
export function agruparMotivos(casos) {
  const porConcepto = new Map();
  for (const c of casos) {
    const k = `${c.caso ? 'caso' : 'valor'}|${c.concepto ?? ''}`;
    if (!porConcepto.has(k)) porConcepto.set(k, []);
    porConcepto.get(k).push(c);
  }

  let motivos = [];
  const sueltos = [];
  for (const [k, xs] of porConcepto) {
    const r = k.startsWith('caso|') ? porCaso(xs) : porValor(xs);
    motivos.push(...r.motivos);
    sueltos.push(...r.sueltos);
  }
  motivos = juntarConceptos(motivos)
    .sort((x, y) => y.unidades - x.unidades || Math.abs(y.suma ?? 0) - Math.abs(x.suma ?? 0));
  return {
    motivos, sueltos,
    unidades: contar(casos),
    unidadesSueltas: contar(sueltos),
  };
}

const contar = (casos) => new Set(casos.map(c => c.key)).size;

/** La diferencia de un caso, o null si no se puede restar (falta un lado y el control no dio la suya). */
export const difDeCaso = (c) => (isNum(c.a) && isNum(c.b) ? c.a - c.b : isNum(c.dif) ? c.dif : null);

const armar = (tipo, casos, extra = {}) => {
  const difs = casos.map(difDeCaso).filter(isNum);
  return {
    tipo, casos, conceptos: [casos[0].concepto ?? ''],
    unidades: contar(casos),
    suma: difs.length ? centavos(difs.reduce((s, d) => s + d, 0)) : null,
    ...extra,
  };
};

function porCaso(casos) {
  const grupos = new Map();
  for (const c of casos) {
    if (!grupos.has(c.caso)) grupos.set(c.caso, []);
    grupos.get(c.caso).push(c);
  }
  const motivos = [], sueltos = [];
  for (const [caso, xs] of grupos) {
    if (contar(xs) >= MIN_MISMO_CASO) motivos.push(armar('caso', xs, { caso }));
    else sueltos.push(...xs);
  }
  return { motivos, sueltos };
}

function porValor(casos) {
  const motivos = [];
  const comparables = (c) => difDeCaso(c) !== null;
  let resto = casos.filter(comparables);
  const sinImportes = casos.filter(c => !comparables(c));

  while (resto.length >= MIN_MISMO_VALOR) {
    const grupo = [mejorPorFalta(resto), mejorPorImporte(resto), mejorPorPorcentaje(resto)]
      .reduce((m, g) => (g && (!m || contar(g.casos) > contar(m.casos)) ? g : m), null);
    if (!grupo) break;
    motivos.push(armar(grupo.tipo, grupo.casos, grupo.extra));
    const dentro = new Set(grupo.casos);
    resto = resto.filter(c => !dentro.has(c));
  }
  return { motivos, sueltos: [...resto, ...sinImportes] };
}

/**
 * ¿`k` casos juntos pueden ser casualidad? `vecinos` son los demás casos de la zona y `ancho` la parte de la zona que
 * ocupa el grupo. Cuenta cuántos grupos así se esperarían si cada caso cayera en cualquier lado (Poisson).
 */
function esCasualidad(k, vecinos, ancho, total) {
  const media = vecinos * ancho;
  let termino = Math.exp(-media), acumulado = 0;
  for (let i = 0; i < k - 1; i++) { acumulado += termino; termino *= media / (i + 1); }
  return total * Math.max(0, 1 - acumulado) > MAX_AZAR;
}

export const enCero = (v) => v === null || v === undefined || centavos(v) === 0;

/** De un lado hay importe y del otro cero o nada: no es "100 % menos", es que ese lado no lo tiene. */
function mejorPorFalta(casos) {
  const faltaA = casos.filter(c => enCero(c.a) && !enCero(c.b));
  const faltaB = casos.filter(c => enCero(c.b) && !enCero(c.a));
  const xs = contar(faltaA) >= contar(faltaB) ? faltaA : faltaB;
  if (contar(xs) < MIN_MISMO_VALOR) return null;
  const lado = xs === faltaA ? 'a' : 'b';
  const sinDato = xs.filter(c => !isNum(c[lado])).length;
  return { tipo: 'falta', casos: xs, extra: { lado, sinDato: sinDato === 0 ? 'no' : sinDato === xs.length ? 'todos' : 'algunos' } };
}

function mejorPorImporte(casos) {
  const grupos = new Map();
  for (const c of casos) {
    if (!isNum(c.a) || !isNum(c.b)) continue;
    // Con descuentos en negativo, "trae más" se lee al revés: van aparte y se dicen de otra forma.
    const d = centavos(difDeCaso(c)), positivos = c.a >= 0 && c.b >= 0, k = Math.round(d * 100) * 2 + (positivos ? 1 : 0);
    if (!grupos.has(k)) grupos.set(k, { importe: d, casos: [], positivos });
    grupos.get(k).casos.push(c);
  }
  const grande = [...grupos.values()].reduce((m, g) => (!m || g.casos.length > m.casos.length ? g : m), null);
  if (!grande || grande.casos.length < MIN_MISMO_VALOR) return null;
  // Si los importes vienen redondeados a miles, coincidir es mucho más fácil que al centavo: se mide con ese escalón.
  const difs = [...grupos.values()].flatMap(g => (g === grande ? [] : g.casos.map(() => g.importe))).sort((x, y) => x - y);
  const escalon = escalonDe(difs);
  let mejor = null;
  for (const { importe, casos: xs, positivos } of grupos.values()) {
    const n = contar(xs);
    if (n < MIN_MISMO_VALOR || (mejor && n <= contar(mejor.casos))) continue;
    const radio = Math.max(5 * escalon, Math.abs(importe) * 0.05);
    // `importe` está siempre en el rango: se cuentan los demás.
    const entre = (desde, hasta) => cuantosAntes(difs, hasta, true) - cuantosAntes(difs, desde, false)
      - (cuantosAntes(difs, importe, true) - cuantosAntes(difs, importe, false));
    // El lado más poblado: en el borde de los datos, promediar los dos disimula la mitad de los vecinos.
    const vecinos = Math.max(entre(importe - radio, importe), entre(importe, importe + radio));
    if (!esCasualidad(n, vecinos, escalon / radio, casos.length)) mejor = { tipo: 'importe', casos: xs, extra: { importe, positivos } };
  }
  return mejor;
}

/** En una lista ordenada, cuántos hay antes de `v` (con `igual`, también los que valen `v`). Sin recorrerla: son miles. */
function cuantosAntes(lista, v, igual) {
  let desde = 0, hasta = lista.length;
  while (desde < hasta) {
    const medio = (desde + hasta) >> 1;
    if (lista[medio] < v || (igual && lista[medio] === v)) desde = medio + 1; else hasta = medio;
  }
  return desde;
}

/** El redondeo de una lista de importes: la potencia de diez más grande que divide a casi todos. Al centavo si no hay. */
function escalonDe(difs) {
  if (difs.length < MIN_MISMO_VALOR) return 0.01;
  for (const e of [100000, 10000, 1000, 100, 10, 1]) {
    if (difs.filter(d => Number.isInteger(Math.round(d * 100) / (e * 100))).length >= difs.length * 0.8) return e;
  }
  return 0.01;
}

/** El mismo porcentaje, por separado en importes positivos y en negativos; con signos opuestos no hay porcentaje que valga. */
function mejorPorPorcentaje(casos) {
  const de = (signo) => ventanaDePorcentaje(casos.filter(c => isNum(c.a) && isNum(c.b)
    && Math.sign(centavos(c.a)) === signo && Math.sign(centavos(c.b)) === signo), signo < 0);
  const pos = de(1), neg = de(-1);
  return !neg || (pos && contar(pos.casos) >= contar(neg.casos)) ? pos : neg;
}

/** La ventana de `ANCHO_PCT` con más casos: con cortes fijos, 12,004 % y 12,006 % caerían en grupos distintos. */
function ventanaDePorcentaje(casos, negativos) {
  if (casos.length < MIN_MISMO_VALOR) return null;
  const xs = casos.map(c => ({ c, p: (c.a / c.b - 1) * 100 })).filter(x => Math.abs(x.p) >= MIN_PCT).sort((x, y) => x.p - y.p);
  let desde = 0, cerca = 0, lejos = 0, mejor = null, n = 0;
  for (let i = 0; i < xs.length; i++) {
    while (xs[i].p - xs[desde].p > ANCHO_PCT) desde++;
    while (xs[i].p - xs[cerca].p > RADIO_PCT) cerca++;
    while (lejos < xs.length && xs[lejos].p - xs[i].p <= RADIO_PCT) lejos++;
    const k = i - desde + 1;
    if (k < MIN_MISMO_VALOR || k <= n) continue;
    if (!esCasualidad(k, lejos - cerca - k, ANCHO_PCT / (2 * RADIO_PCT), xs.length)) { mejor = [desde, i + 1]; n = k; }
  }
  if (!mejor) return null;
  const g = xs.slice(...mejor);
  if (contar(g.map(x => x.c)) < MIN_MISMO_VALOR) return null;
  return { tipo: 'porcentaje', casos: g.map(x => x.c), extra: { razon: razonDe(g), negativos } };
}

/** La razón a/b del grupo, tomada del caso de mayor importe: es el que menos ruido de centavos trae. */
const razonDe = (g) => {
  const c = g.reduce((m, x) => (Math.abs(x.c.b) > Math.abs(m.b) ? x.c : m), g[0].c);
  return c.a / c.b;
};

/**
 * Los mismos legajos con el mismo porcentaje en jubilación, en ley 19.032 y en obra social son una decisión, no
 * tres. Se juntan sólo si el conjunto de unidades es EXACTAMENTE el mismo.
 */
function juntarConceptos(motivos) {
  const out = new Map();
  for (const m of motivos) {
    const valor = m.tipo === 'porcentaje' ? `${m.negativos}${(m.razon * 100 - 100).toFixed(2)}` : m.tipo === 'falta' ? `${m.lado}${m.sinDato}` : null;
    const claves = [...new Set(m.casos.map(c => c.key))].sort().join('|');
    const k = valor === null ? Symbol('solo') : `${m.tipo}|${valor}|${claves}`;
    const previo = out.get(k);
    if (!previo) { out.set(k, m); continue; }
    previo.conceptos.push(...m.conceptos);
    previo.casos.push(...m.casos);
    previo.suma = null;   // un concepto puede estar en pesos y el otro en días: juntos no se suman
  }
  return [...out.values()];
}

// ── Cómo se dice cada motivo ────────────────────────────────────────────────

const fmt = (v, dec = 2) => Math.abs(v).toLocaleString('es-AR', { minimumFractionDigits: dec, maximumFractionDigits: dec });
const enumerar = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`);

/** Qué tan lejos está un porcentaje de uno que alguien aplicaría a propósito (entero, medio punto, un doceavo o dos). */
const lejania = (p) => Math.min(Math.abs(p - Math.round(p * 2) / 2), Math.abs(p - 100 / 12), Math.abs(p - 100 / 6));

/**
 * El mismo par de importes se puede decir de dos formas: "el Reporte trae 12 % más" o "el Tabulado trae 10,71 %
 * menos". Las dos son ciertas; se elige la que da el número redondo, que es la que el analista reconoce.
 */
export function describirPorcentaje(razon) {
  const deA = (razon - 1) * 100;        // a contra b
  const deB = (1 / razon - 1) * 100;    // b contra a
  const usaA = lejania(Math.abs(deA)) <= lejania(Math.abs(deB));
  return { lado: usaA ? 'a' : 'b', pct: usaA ? deA : deB };
}

/**
 * @param {object} motivo  uno de `agruparMotivos().motivos`
 * @param {object} lados
 * @param {string} lados.a  cómo se llaman los dos importes ("el Tabulado")
 * @param {string} lados.b
 * @param {'a'|'b'} [lados.sujeto]  de cuál se habla primero cuando la frase vale para los dos
 * @param {object} [lados.pistas]   `{ sube, baja, doceavo, importe, falta }`: lo que puede haber detrás en ESE control.
 *        Sin pista declarada no se dice nada: un aumento explica un sueldo distinto, pero no un aporte ni unos días.
 * @returns {{ titulo:string, valor:string, pista:string|null }}
 */
export function textoDeMotivo(motivo, lados = {}) {
  const concepto = enumerar(motivo.conceptos.filter(Boolean));
  const pre = concepto ? `${concepto}: ` : '';
  const A = lados.a || 'un archivo', B = lados.b || 'el otro', pistas = lados.pistas || {};
  const May = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const frase = (s) => { const t = s.replace(/ de el /g, ' del '); return pre ? pre + t : May(t); };

  if (motivo.tipo === 'caso') {
    // Si el caso ya nombra al concepto, no se repite adelante.
    const yaLoDice = concepto && motivo.caso.toLowerCase().includes(concepto.toLowerCase());
    return { titulo: yaLoDice ? May(motivo.caso) : (pre ? `${pre}${motivo.caso.charAt(0).toLowerCase()}${motivo.caso.slice(1)}` : May(motivo.caso)), valor: '', pista: null };
  }
  if (motivo.tipo === 'falta') {
    const [falta, tiene] = motivo.lado === 'a' ? [A, B] : [B, A];
    const como = { todos: 'no lo trae', algunos: 'lo trae en cero o no lo trae' }[motivo.sinDato] || 'está en cero';
    return { titulo: frase(`${falta} ${como} y ${tiene} ${motivo.sinDato === 'no' || !motivo.sinDato ? 'no' : 'sí'}`), valor: 'un solo lado', pista: pistas.falta || null };
  }
  if (motivo.tipo === 'importe') {
    const d = motivo.importe, desdeB = lados.sujeto === 'b', mas = desdeB ? d < 0 : d > 0;
    return {
      titulo: frase(motivo.positivos === false ? `la misma diferencia de ${fmt(d)} entre ${A} y ${B}`
        : `${desdeB ? B : A} trae ${fmt(d)} ${mas ? 'más' : 'menos'} que ${desdeB ? A : B}`),
      valor: `${fmt(d)} fijo`, pista: pistas.importe || null,
    };
  }
  const { lado, pct } = describirPorcentaje(motivo.razon);
  const [quien, otro] = lado === 'a' ? [A, B] : [B, A];
  const doceavo = Math.abs(Math.abs(pct) - 100 / 12) <= ANCHO_PCT;
  // Entre períodos importa si sube o baja lo de ahora, no cómo quedó dicho.
  const sube = motivo.razon > 1;
  return {
    titulo: frase(motivo.negativos ? `en negativo, el importe de ${quien} es ${fmt(pct)} % ${pct > 0 ? 'más grande' : 'más chico'} que el de ${otro}`
      : `${quien} trae ${fmt(pct)} % ${pct > 0 ? 'más' : 'menos'} que ${otro}`),
    valor: `${pct > 0 ? '+' : '−'}${fmt(pct)} %`,
    pista: motivo.negativos ? null : (doceavo && pistas.doceavo) || (sube ? pistas.sube : pistas.baja) || null,
  };
}

// ── De cada control, sus casos ──────────────────────────────────────────────
//
// Un control nuevo se suma acá con una función que lee su resultado guardado. Sin adaptador, la pantalla
// simplemente no ofrece el bloque: no hay un default que agrupe mal.

const TAB_REP = { a: 'el Tabulado', b: 'el Reporte', sujeto: 'b' };
const FALTA_CARGAR = 'Puede ser un concepto que quedó sin cargar o sin informar de ese lado.';
const UN_AUMENTO = 'El mismo porcentaje en todos: un aumento aplicado de un solo lado da exactamente esto.';
const PISTAS_SUELDO = { sube: UN_AUMENTO, baja: UN_AUMENTO, falta: FALTA_CARGAR,
  doceavo: 'Es justo un doceavo: mirá si es un presentismo o un proporcional.',
  importe: 'El mismo importe en todos: fijate si falta una suma fija de un solo lado.' };
const conDif = (v) => isDiff(v);

/** El texto de una fila sin lo que cambia de legajo en legajo (importes, fechas, aclaraciones): queda el caso. */
export function casoDeTexto(obs) {
  const [primera, ...resto] = String(obs ?? '')
    .replace(/\([^()]*(\([^()]*\)[^()]*)*\)/g, ' ')
    .replace(/\s+/g, ' ').replace(/ ([,.;:])/g, '$1').trim()
    // Hasta el primer corte de frase. Un punto de abreviatura ("A.R.T. ") no corta: se piden tres minúsculas antes.
    .split(/(?<=[a-záéíóúñ]{3})\.(?= |$)|[;:](?= |$)/);
  // "Acreditación: el legajo no tiene pagas" con una sola palabra adelante no dice qué pasó.
  const s = (primera.includes(' ') ? primera : [primera, resto[0]].filter(Boolean).join(':'))
    .replace(/ (del?|el|al|por|en|hasta)? ?\d{4}-\d{2}(-\d{2})?/g, ' ')
    .replace(/\$? ?(?<![A-Za-z\d])[-−]?\d[\d.,]*( ?%)?/g, ' … ')
    .replace(/\s+/g, ' ').replace(/ ([,.])/g, '$1').replace(/[ .,;:]+$/, '').trim();
  return s || null;
}

/** Los conceptos pueden estar unos en pesos y otros en días u horas, y el control no guarda cuál es cuál. */
const porConcepto = (c) => c.concepto || '';

/** El caso de una fila cuyo texto empieza nombrando el concepto ("Cuota sindical (8520): liquidado…"): lo que sigue. */
const casoSinConcepto = (f) => casoDeTexto(String(f.obs ?? '').replace(new RegExp(`^${String(f.concepto || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:? ?`), ''));

const deM4p = (lados, importes, opts = {}) => ({
  lados,
  medida: opts.medida,
  deFila(f, results) {
    if (!f.alerta || f.sinComparar || f.aviso || f.legajo === '' || f.legajo == null) return [];
    const nombre = results?.nombres?.[f.legajo];
    const base = { key: String(f.legajo), id: String(f.legajo), ...(nombre ? { nombre } : {}), concepto: opts.concepto?.(f) ?? '', detalle: f.obs || '' };
    // Sin la tolerancia del cliente a propósito: a quién marcar ya lo decidió este control con la suya, y el
    // mismo par puede ser en días.
    const propios = opts.casos?.(f, results);
    if (propios?.length) return propios.map(c => ({ ...base, ...c }));
    const pares = (importes?.(f) || []).filter(p => isNum(p.a) && isNum(p.b) && Math.abs(p.a - p.b) > REDONDEO_PAR);
    if (pares.length) return pares.map(p => ({ ...base, concepto: p.concepto ?? base.concepto, a: p.a, b: p.b }));
    return [{ ...base, caso: opts.caso?.(f) || f.caso || casoDeTexto(f.obs) || 'Para revisar' }];
  },
  casos(results) { return (results.filas || []).flatMap(f => this.deFila(f, results)); },
});

const porCentroDeCosto = (cols, ladoTab) => (results) => (results.rows || []).flatMap(r => cols
  .filter(c => r[c.d] !== null && conDif(r[c.d]))
  .map(c => ({ ...unidadCentro(r),
    concepto: c.label, a: r[c[ladoTab]] ?? null, b: r[c.r] ?? null })));

const catRend = (suf, label) => ({ label, d: `d${suf}`, r: `r${suf}`, t: `t${suf}`, c: `c${suf}` });
const CATS_COMUNES = [catRend('Precio', 'Precio'), catRend('Estimulo', 'Asig. estímulo'), catRend('Cargas', 'Cargas SS'),
  catRend('ProvMes', 'Prov. mes'), catRend('ProvCcss', 'Prov. CCSS mes')];

/** Las categorías de cada control por centro de costo, con el campo de cada lado y el de la diferencia. */
export const CATEGORIAS_POR_CENTRO = {
  rend_vs_tabu: [...CATS_COMUNES, catRend('Retiros', 'Retiros'), catRend('Fal', 'FAL')].map(c => ({ label: c.label, dif: c.d, a: c.t, b: c.r })),
  rend_vs_asiento: CATS_COMUNES.map(c => ({ label: c.label, dif: c.d, a: c.c, b: c.r })),
};

const deLegajo = (results) => {
  const keyFn = makeLegajoKey(results.legajoKeyMode);
  return (r) => ({ key: keyFn(r.legajo), id: String(r.legajo ?? ''), nombre: r.nombre || '' });
};
const pares = (rows, unidad, defs) => rows.flatMap(r => defs
  .filter(d => conDif(d.dif(r)))
  .map(d => ({ ...unidad(r), concepto: d.concepto, a: d.a(r), b: d.b(r) })));

/** Quien está en un solo archivo (D-140) no tiene dos importes para restar: el motivo es el archivo donde falta. */
const FALTA_EN_REPORTE = 'Está en el Tabulado y falta en el Reporte';
const FALTA_EN_TAB = 'Está en el Reporte y falta en el Tabulado';
const empleadosDeUnLado = (results, solos) => solos.map(r => ({ ...deLegajo(results)(r),
  caso: ladoUnico(r) === 'tabulado' ? FALTA_EN_REPORTE : FALTA_EN_TAB }));
export const unidadCentro = (r) => ({ key: `${r.ccCode ?? ''}|${r.ccName ?? ''}`, id: r.ccCode || r.ccName, nombre: r.ccName });

const deVariacion = {
  lados: { a: 'este período', b: 'el anterior', pistas: {
    sube: 'El mismo porcentaje en todos: un aumento general da exactamente esto.',
    importe: 'El mismo importe en todos: puede ser una suma fija del mes.',
    falta: 'Un concepto que aparece o desaparece de un período al otro.' } },
  casos: (results) => (results.rows || []).flatMap(r => (results.grupos || []).filter(g => conDif(r.valores[g.key]?.diff)).map(g => {
    const v = r.valores[g.key];
    return { key: String(r.legajo), id: String(r.legajo), nombre: r.nombre || '', concepto: g.label, a: v.actual, b: v.anterior, dif: v.diff };
  })),
};

/**
 * controlId → `{ lados, casos(results), medida? }`. `medida(caso)`: en qué se mide su diferencia, si el control no la da
 * siempre en pesos. Dos diferencias en medidas distintas no se suman ni se comparan entre sí.
 */
const ADAPTADORES = {
  brutos: { lados: { ...TAB_REP, pistas: PISTAS_SUELDO }, casos: (results) => [...pares(results.rows, deLegajo(results), [
    { concepto: 'Sueldo básico (SAL_BASE)', dif: r => r.ctrlSalBase, a: r => r.tabValSal, b: r => r.salBase },
    { concepto: 'A cuenta de futuros aumentos', dif: r => r.ctrlACuFutAumen, a: r => r.tabValAcu, b: r => r.aCuFutAumen },
  ]), ...empleadosDeUnLado(results, soloDeUnLadoBrutos(results))] },
  gs_pers: { lados: { ...TAB_REP, pistas: { falta: FALTA_CARGAR } }, casos: (results) => [...pares(results.rows, deLegajo(results), [
    { concepto: 'Gastos personales', dif: r => r.ctrlGtos, a: r => r.tabValGtos, b: r => r.gtos },
    { concepto: 'Descuento cochera', dif: r => r.ctrlDto, a: r => r.tabValDto, b: r => r.dto },
  ]), ...empleadosDeUnLado(results, soloDeUnLadoGsPers(results))] },
  nr: { lados: { ...TAB_REP, pistas: { falta: FALTA_CARGAR } }, casos: (results) => [...pares(results.rows, deLegajo(results), NR_CONCEPTS.map(c => ({
    concepto: c.label, dif: r => r.valores[c.key]?.ctrl ?? null, a: r => r.valores[c.key].tabVal, b: r => r.valores[c.key].nrVal,
  }))), ...empleadosDeUnLado(results, soloDeUnLadoNr(results))] },
  rend_x_ee: { lados: { a: 'el Reporte', b: 'lo calculado' }, casos: (results) => [...pares(results.rows, deLegajo(results), [
    { concepto: 'Costo total', dif: r => r.dif, a: r => r.repTotal, b: r => r.calcTotal },
  ]), ...soloDeUnLadoRendXEe(results).map(r => ({ ...deLegajo(results)(r), caso: r.soloEnTab ? FALTA_EN_REPORTE : FALTA_EN_TAB }))] },
  rend_vs_tabu: { lados: TAB_REP, casos: (results) => [
    ...porCentroDeCosto([...CATS_COMUNES, catRend('Retiros', 'Retiros'), catRend('Fal', 'FAL')], 't')(results),
    ...soloDeUnLadoRendVsTabu(results).map(r => ({ ...unidadCentro(r), caso: r.soloEnTab ? FALTA_EN_REPORTE : FALTA_EN_TAB })),
  ] },
  rend_vs_asiento: { lados: { a: 'el asiento', b: 'el Reporte' }, casos: (results) => [
    ...porCentroDeCosto(CATS_COMUNES, 'c')(results),
    ...soloDeUnLadoRendVsAsiento(results).map(r => ({ ...unidadCentro(r),
      caso: r.soloEnConta ? 'Está en la Contabilidad y falta en el Reporte' : 'Está en el Reporte y falta en la Contabilidad' })),
  ] },
  gtn_gsma: { lados: { a: 'Net Pay', b: 'ER Net Paid' }, casos: (results) => (results.empleados || []).filter(e => conDif(e.diferencia))
    .map(e => ({ key: e.clave, id: String(e.legajo ?? e.clave), nombre: e.nombre || '', concepto: 'Neto', a: e.netPay, b: e.erNetPaid })) },
  control_netos: { lados: { a: 'lo liquidado', b: 'lo esperado' }, casos: casosDeNetos },
  novedades_liquidacion: { lados: { a: 'la novedad', b: 'la liquidación' }, casos: casosDeNovedades,
    medida: (c) => (/\(cantidad\)$/.test(c.concepto || '') ? c.concepto : '') },
  variaciones_sueldos: deVariacion,
  // Acá el analista elige cualquier concepto, también días o descuentos: un aumento general no los explica.
  variaciones_conceptos: { ...deVariacion, lados: { ...deVariacion.lados, pistas: { falta: deVariacion.lados.pistas.falta } }, medida: porConcepto },
  pop_variaciones: { lados: {}, casos: (results) => (results.control?.difs || []).flatMap(d => d.campos.map(c => ({
    key: String(d.legajo), id: String(d.legajo), nombre: d.nombre || '', concepto: c.campo,
    caso: 'no coincide con el reporte de Axton', detalle: `Axton: ${c.axton}. Generado: ${c.generado}.`,
  }))) },
  cat_x_empleados: { lados: {}, casos: casosDeCategorias },

  m4p_netos: deM4p({ a: 'este mes', b: 'el mes anterior' }, null, { casos: casosDeVariacionDeNetos }),
  m4p_aportes: deM4p({ a: 'lo liquidado', b: 'lo esperado' }, f => (f.real && f.esp ? [
    { concepto: 'Jubilación', a: f.real.jub, b: f.esp.jub }, { concepto: 'Ley 19.032', a: f.real.ley, b: f.esp.ley },
    { concepto: 'Obra social', a: f.real.os, b: f.esp.os }].filter(p => Math.abs(p.a - p.b) > 1) : [])),
  m4p_vacaciones: deM4p({ a: 'lo pagado', b: 'lo descontado' }, f => [{ concepto: 'Días de vacaciones', a: f.pag, b: f.des }]),
  m4p_aportes_sac: deM4p({ a: 'Meta4', b: 'lo esperado' }, f => [{ concepto: 'Base del SAC', a: f.baseM4, b: f.baseEsp }],
    { caso: f => (f.dias ? 'aportes del SAC distintos de los esperados' : 'SAC sin días del semestre para calcular la base') }),
  m4p_siradig: deM4p({}, null, { concepto: f => f.rubro || '' }),
  m4p_cargas_familia: deM4p({ a: 'lo computado', b: 'lo que corresponde' }, null, { casos: casosDeCargas }),
  m4p_novedades: deM4p({}, null, { concepto: f => f.novedad || '',
    caso: f => f.caso || (f.valor === null ? 'novedad cargada a un legajo sin ninguna paga en el mes' : 'novedad cargada y no liquidada') }),
  m4p_forzados: deM4p({}, null, { concepto: f => f.concepto || '',
    caso: f => f.caso || (f.cargado === null ? 'valor cargado vacío o ilegible' : 'valor cargado distinto de lo liquidado en cada paga del mes') }),
  m4p_negativos: deM4p({}, null, { concepto: f => f.concepto || f.columna || '' }),
  m4p_desglosada: deM4p({ a: 'la desglosada', b: 'lo liquidado' }, f => [{ concepto: 'Neto', a: f.netoDesglosada, b: f.netoLiquidado }]),
  m4p_contribuciones: deM4p({ a: 'lo liquidado', b: 'lo esperado' }, f => [{ a: f.liquidado, b: f.esperado }], { concepto: f => f.concepto || '',
    // Los que pasaron del mismo porcentaje al mismo porcentaje son un cambio, no varios: acá los dos valores SON el motivo.
    caso: f => (/: (.+ el mes anterior y .+? este mes)/.exec(f.obs || '')?.[1]
      ?? (/entra este mes con/.test(f.obs || '') ? 'entra este mes con otro porcentaje que el resto'
        : /no tiene valor de .+ en la tabla de convenios/.test(f.obs || '') ? 'liquidado y el convenio del legajo no lo tiene en la tabla de convenios de Meta4'
          : casoSinConcepto(f))) }),
  m4p_ausentismo: deM4p({ a: 'lo liquidado', b: 'lo cargado' }, f => [{ a: f.liquidado, b: f.cargado }], { concepto: f => f.novedad || '',
    // Una licencia que cruza de mes trae su propio caso: lo que falta en éste puede estar liquidado en el otro.
    caso: f => f.caso || (f.noComparable ? 'cargado y no se pudo comparar contra lo liquidado'
      : f.liquidado === null ? (f.sugerencia === 'real' ? 'cargado y la liquidación del mes no lo tomó' : 'cargado y el legajo no tiene pagas en el mes')
        : f.cargado === null ? `liquidado sin novedad cargada${f.sugerencia === 'explicado' ? ', probablemente explicado' : ''}` : null) }),
  m4p_planilla_novedades: deM4p({ a: 'lo cargado', b: 'la planilla' }, f => (f.diferencia ? [{ a: f.cargado, b: f.planilla }] : []), { concepto: f => f.concepto || '', medida: porConcepto }),
  m4p_planilla_ausencias: deM4p({ a: 'lo cargado', b: 'la planilla' }, f => (f.diferencia ? [{ a: f.cargado, b: f.planilla }] : []), { concepto: f => f.concepto || '' }),
  m4p_acreditacion: deM4p({ a: 'lo acreditado', b: 'el neto' }, null, { casos: casosDeAcreditacion }),
  m4p_bancarios: deM4p({}, null, { caso: f => (/^Forma de pago "/.test(f.obs || '') ? 'forma de pago incorrecta o no configurada'
    : /^Transferencia con CBU de la entidad/.test(f.obs || '') ? 'transferencia con CBU y sin banco en el maestro'
      : /^Banco del maestro/.test(f.obs || '') ? 'el banco del maestro no es el de la entidad del CBU'
        : f.repetido === 'cbu' ? 'el mismo CBU en otro legajo'
          : f.repetido === 'cuil' ? 'el mismo CUIL cobró con dos legajos de la misma empresa' : null) }),
  m4p_sac: deM4p({}, null, { concepto: () => 'SAC', caso: f => f.caso || null }),
  m4p_concepto_falta: deM4p({}, null, { concepto: f => f.concepto || '', caso: f => f.caso || null }),
  m4p_aumento_sin_retro: deM4p({}, null, { concepto: f => f.concepto || '', caso: f => f.caso || null }),
  m4p_ganancias: deM4p({}, null, { concepto: f => f.renglon || '', caso: f => f.caso || null }),
  m4p_ganancias_impuesto: deM4p({}, null, { concepto: f => f.paso || '', caso: f => f.caso || null }),
  m4p_ganancias_variaciones: deM4p({}, null, { concepto: f => f.renglon || '', caso: f => f.caso || null }),
  m4p_dotacion: deM4p({}),
  // La unidad es el parámetro de cada sociedad: el mismo en dos sociedades son dos.
  m4p_parametros_vigencia: { lados: {},
    deFila: (f, results) => (!f.alerta || f.sinComparar || f.aviso ? [] : [{ key: `${f.sociedad}|${f.concepto}`,
      id: [`${f.concepto} ${f.nombre || ''}`.trim(), results?.sociedades?.length > 1 && `sociedad ${f.sociedad}`].filter(Boolean).join(' · '),
      concepto: `${f.concepto} ${f.nombre || ''}`.trim(), caso: f.caso === 'Sin valor' ? 'sin valor en fechas con pagos' : 'dos valores para las mismas fechas', detalle: f.obs || '' }]),
    casos(results) { return (results.filas || []).flatMap(f => this.deFila(f, results)); } },
  m4p_sobregiros: deM4p({}, null, { caso: f => (f.saldo < 0 ? 'se recuperó de más' : null) }),
  m4p_vencimientos: deM4p({}),
  m4p_netos_imposibles: deM4p({}, null, { caso: f => (/^Neto mayor que los haberes/.test(f.obs || '') ? 'neto mayor que los haberes' : null) }),
};

/** Variación de netos marca por el neto sin retroactivos ni no habituales, por los haberes habituales, y aparte por un anticipo sin pagar. */
function casosDeVariacionDeNetos(f, results) {
  // Con la liquidación guardada, la pantalla muestra eso en vez del párrafo (js/ui/reciboNetos.js).
  const recibo = f.recibo?.length && results.conceptosRecibo ? { recibo: { fila: f, results } } : {};
  return motivosDeVariacionDeNetos(f).map(c => ({ ...c, ...recibo }));
}

function motivosDeVariacionDeNetos(f) {
  const out = f.anticipoSinPagar ? [{ concepto: '', caso: 'anticipo descontado sin un anticipo pagado que lo cubra' }] : [];
  if (!f.netoAnt) return [...out, { concepto: '', caso: 'sin neto el mes anterior' }];
  if (f.marcaPorHaberes) return [...out, { concepto: 'Haberes habituales', a: f.hhAct, b: f.hhAnt }];
  // El control no guarda aparte cuál de las dos cosas lo marcó: lo dice en la observación.
  if (/^La variación queda dentro del umbral/.test(f.obs || '')) return out;
  return [...out, f.varHabPct === null || f.varHabPct === undefined ? { concepto: 'Neto', a: f.netoAct, b: f.netoAnt }
    : { concepto: 'Neto sin retroactivos ni no habituales', a: f.habAct, b: f.habAnt }];
}

/** Una misma paga puede tener el CBU equivocado y además otro importe. */
function casosDeAcreditacion(f, results) {
  const out = [];
  // Dos archivos del banco pueden traer al mismo legajo en el mismo renglón: sin el importe serían la misma diferencia.
  const repetida = (o) => o !== f && o.alerta && o.legajo === f.legajo && o.obs === f.obs && o.acreditado !== f.acreditado;
  if (!isNum(f.neto) && isNum(f.acreditado) && results?.filas?.some(repetida)) return [{ caso: casoDeTexto(f.obs), detalle: `${f.obs} Importe: ${formatAmount(f.acreditado)}.` }];
  if (/El CBU del archivo .+ no es ninguno de/.test(f.obs || '')) out.push({ caso: 'el CBU del archivo no es ninguno de los vigentes en Meta4' });
  if (/Acreditado en la cuenta en dólares/.test(f.obs || '')) out.push({ caso: 'acreditado en la cuenta en dólares del legajo y no en la de pesos' });
  // Con diferencia de centavos el control no marca el importe: sólo va si él mismo la informó.
  if (/Acreditado .+ contra neto/.test(f.obs || '') && isNum(f.neto) && isNum(f.acreditado)) out.push({ concepto: 'Neto', a: f.acreditado, b: f.neto });
  return out;
}

/** Lo que el control de cargas de familia puede escribir en la observación. Un legajo puede traer varias. */
const HALLAZGOS_CARGAS = [
  'Carga no importada', 'Carga distinta', 'Carga en Meta4 que no está en el XML', 'Quedó el número de ARCA, no la letra', 'No quedó importado',
  'Sin presentación en el ZIP', 'Eligió otro agente de retención', 'No se calcula el importe',
];
/** Cargas de familia: los importes de cónyuge e hijos van como importes; lo demás, con el texto del control. */
function casosDeCargas(f) {
  const obs = f.obs || '';
  const par = (concepto, esp, dif) => (isNum(esp) && isNum(dif) && Math.abs(dif) > 1 ? [{ concepto, a: centavos(esp + dif), b: esp }] : []);
  const casos = HALLAZGOS_CARGAS.filter(h => obs.includes(h));
  if (/Deducción por cargas de familia computada .+ no está en ningún ZIP/.test(obs)) casos.push('Deducción computada y el empleado no está en ningún ZIP cargado');
  if (/Deducción por cargas de familia computada .+ eligió otro agente/.test(obs)) casos.push('Deducción computada y el empleado eligió otro agente de retención');
  return [...casos.map(caso => ({ caso })), ...par('Deducción por cónyuge', f.espC, f.difC), ...par('Deducción por hijos', f.espH, f.difH)];
}

/** EE x CATEG compara textos: el motivo es el par de valores que se repite ("Convenio: dice A y el Tabulado B"). */
function casosDeCategorias(results) {
  const persona = (r) => ({ key: String(r.id), id: String(r.id), nombre: r.apellidoNombre || [r.apellido, r.nombre].filter(Boolean).join(' ') });
  const dice = (v) => (v ? `"${v}"` : 'nada');
  return [
    ...(results.fieldDiscrepancies || []).flatMap(r => (r.diffs || []).map(d => ({
      ...persona(r), concepto: d.label, caso: `el Reporte dice ${dice(d.cat)} y el Tabulado ${dice(d.tab)}`,
    }))),
    ...(results.missingInTab || []).map(r => ({ ...persona(r), caso: FALTA_EN_TAB })),
    ...(results.missingInCat || []).map(r => ({ ...persona(r), caso: FALTA_EN_REPORTE })),
  ];
}

/** Netos: si el control ya sabe qué rubro lo causa, ése es el motivo; si no, lo que quedó sin explicar. */
function casosDeNetos(results) {
  const keyFn = makeLegajoKey(results.legajoKeyMode);
  const varias = (results.empresas || []).length > 1;
  return (results.rows || []).filter(r => r.residuo !== null && isDiff(r.residuo, results.tolerancia)).map(r => ({
    key: varias ? `${r.empresa}|${keyFn(r.legajo)}` : keyFn(r.legajo), id: String(r.legajo), nombre: r.nombre || '',
    concepto: 'Neto', a: r.netoAjustado, b: r.netoAjustado === null ? null : r.netoAjustado - r.residuo,
    caso: r.anticipoDistinto?.resto === 0 ? 'anticipo pagado y descontado por importes distintos'
      : r.escalaOk === false ? 'básico fuera de la escala del convenio'
      : results.topeUsado === null && r.excedenteTope > REDONDEO_TOPE ? 'supera el tope de aportes y el tope no está declarado'
        : r.perfilJubilado && !r.jubilado ? 'aporta como jubilado y no está confirmado como tal' : null,
  }));
}

function casosDeNovedades(results) {
  const nada = new Set(results.legajosSinNadaComparado || []);
  return (results.filas || []).flatMap(f => {
    const base = { key: f.clave, id: String(f.legajo ?? f.clave), nombre: f.nombre || '', concepto: f.rotulo || f.codigo };
    if (f.banda === 'difiere') {
      if (isDiff(f.difImporte)) return [{ ...base, a: f.novImporte, b: f.liqImporte }];
      return [{ ...base, concepto: `${base.concepto} (cantidad)`, a: f.novCantidad, b: f.liqCantidad }];
    }
    const paraRevisar = f.banda === 'sin_contraparte'
      ? !(f.lado === 'solo_novedad' && f.motivo === 'sin_liquidacion_esperada') : nada.has(f.clave);
    return paraRevisar ? [{ ...base, caso: MOTIVO_LABEL[f.motivo] || 'no se pudo comparar' }] : [];
  });
}

/**
 * Los motivos de un control ya corrido, o `null` si el control no se agrupa, no tiene diferencias, o sus casos no
 * coinciden con lo que él mismo cuenta (en ese caso no se muestra un agrupado que diría otro número).
 *
 * @param {string} controlId
 * @param {object} results  el resultado guardado de la corrida
 * @param {object} summary  el `summarize` del control: su `unitsWithDiff` es la cuenta que manda
 */
export function motivosDe(controlId, results, summary) {
  const ad = ADAPTADORES[controlId];
  if (!ad || !results || results.error || !(summary?.unitsWithDiff > 0) || summary.sinControlar) return null;
  const casos = withTolerance(toleranceOfResults(results), () => ad.casos(results));
  const r = agruparMotivos(casos);
  if (r.unidades !== summary.unitsWithDiff) return null;
  return { ...r, unit: summary.unit, lados: ad.lados, medida: ad.medida,
    motivos: r.motivos.map((m, i) => ({ id: `m${i}`, ...m, ...textoDeMotivo(m, ad.lados) })) };
}

/** Los casos de una sola fila de un control del paquete: con ellos se sabe qué respuesta de la revisión es de esa fila. */
export const casosDeFila = (controlId, fila, results) => ADAPTADORES[controlId]?.deFila?.(fila, results) ?? [];

/** Los controles que saben agruparse (para el test que recorre el registry). */
export const CONTROLES_CON_MOTIVOS = Object.keys(ADAPTADORES);
