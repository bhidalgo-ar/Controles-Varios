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
// Dentro del mismo concepto: mismo importe al centavo, o mismo porcentaje (con dos decimales), en 3 casos o más
// (con dos, la coincidencia puede ser casualidad). Los controles que no comparan importes se agrupan por el caso
// que informa el propio control ("Transferencia sin CBU"), desde 2: ahí la repetición no es casualidad, es el
// nombre del caso. Se arma primero el grupo más grande, así un mismo aumento no queda partido porque tres de los
// legajos tienen además el mismo sueldo.

import { makeLegajoKey } from '../utils/legajo.js';
import { isDiff, toleranceOfResults, withTolerance } from './tolerance.js';
import { NR_CONCEPTS } from './nr.js';
import { MOTIVO_LABEL } from './novedadesLiquidacion.js';

/** Desde cuántos casos una coincidencia de importe o de porcentaje se informa como motivo. */
export const MIN_MISMO_VALOR = 3;
/** Desde cuántos casos se junta lo que el control ya nombra igual. */
export const MIN_MISMO_CASO = 2;
/** Dos porcentajes son "el mismo" si difieren en no más que esto (puntos porcentuales): lo que se ve con dos decimales. */
const ANCHO_PCT = 0.01;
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

const armar = (tipo, casos, extra = {}) => {
  const conDif = casos.filter(c => isNum(c.a) && isNum(c.b));
  return {
    tipo, casos, conceptos: [casos[0].concepto ?? ''],
    unidades: contar(casos),
    suma: conDif.length ? centavos(conDif.reduce((s, c) => s + (c.a - c.b), 0)) : null,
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
  let resto = casos.filter(c => isNum(c.a) && isNum(c.b));
  const sinImportes = casos.filter(c => !(isNum(c.a) && isNum(c.b)));

  while (resto.length) {
    const grupo = [mejorPorFalta(resto), mejorPorImporte(resto), mejorPorPorcentaje(resto)]
      .reduce((m, g) => (g && (!m || contar(g.casos) > contar(m.casos)) ? g : m), null);
    if (!grupo || contar(grupo.casos) < MIN_MISMO_VALOR) break;
    motivos.push(armar(grupo.tipo, grupo.casos, grupo.extra));
    const dentro = new Set(grupo.casos);
    resto = resto.filter(c => !dentro.has(c));
  }
  return { motivos, sueltos: [...resto, ...sinImportes] };
}

/** De un lado hay importe y del otro cero: no es "100 % menos", es que ese lado no lo tiene. */
function mejorPorFalta(casos) {
  const faltaA = casos.filter(c => centavos(c.a) === 0 && centavos(c.b) !== 0);
  const faltaB = casos.filter(c => centavos(c.b) === 0 && centavos(c.a) !== 0);
  const xs = faltaA.length >= faltaB.length ? faltaA : faltaB;
  return xs.length ? { tipo: 'falta', casos: xs, extra: { lado: xs === faltaA ? 'a' : 'b' } } : null;
}

function mejorPorImporte(casos) {
  const grupos = new Map();
  for (const c of casos) {
    const d = centavos(c.a - c.b);
    if (!grupos.has(d)) grupos.set(d, []);
    grupos.get(d).push(c);
  }
  let mejor = null;
  for (const [importe, xs] of grupos) if (!mejor || contar(xs) > contar(mejor.casos)) mejor = { tipo: 'importe', casos: xs, extra: { importe } };
  return mejor;
}

/** La ventana de `ANCHO_PCT` con más casos: con cortes fijos, 12,004 % y 12,006 % caerían en grupos distintos. */
function mejorPorPorcentaje(casos) {
  const xs = casos.filter(c => centavos(c.a) !== 0 && centavos(c.b) !== 0)
    .map(c => ({ c, p: (c.a / c.b - 1) * 100 })).sort((x, y) => x.p - y.p);
  let desde = 0, mejor = [0, 0];
  for (let i = 0; i < xs.length; i++) {
    while (xs[i].p - xs[desde].p > ANCHO_PCT) desde++;
    if (i - desde + 1 > mejor[1] - mejor[0]) mejor = [desde, i + 1];
  }
  const g = xs.slice(...mejor);
  if (!g.length) return null;
  return { tipo: 'porcentaje', casos: g.map(x => x.c), extra: { razon: razonDe(g) } };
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
    const valor = m.tipo === 'porcentaje' ? (m.razon * 100 - 100).toFixed(2) : m.tipo === 'falta' ? m.lado : null;
    const claves = [...new Set(m.casos.map(c => c.key))].sort().join('|');
    const k = valor === null ? Symbol('solo') : `${m.tipo}|${valor}|${claves}`;
    const previo = out.get(k);
    if (!previo) { out.set(k, m); continue; }
    previo.conceptos.push(...m.conceptos);
    previo.casos.push(...m.casos);
    previo.suma = centavos((previo.suma ?? 0) + (m.suma ?? 0));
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
 * @param {{ a:string, b:string, sujeto?:'a'|'b', entrePeriodos?:boolean }} lados  cómo se llaman los dos importes
 *        ("el Tabulado"), y de cuál se habla primero cuando la frase vale para los dos
 * @returns {{ titulo:string, valor:string, pista:string|null }}
 */
export function textoDeMotivo(motivo, lados = {}) {
  const concepto = enumerar(motivo.conceptos.filter(Boolean));
  const pre = concepto ? `${concepto}: ` : '';
  const A = lados.a || 'un archivo', B = lados.b || 'el otro';
  const May = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const frase = (s) => (pre ? pre + s : May(s));

  if (motivo.tipo === 'caso') {
    // Si el caso ya nombra al concepto, no se repite adelante.
    const yaLoDice = concepto && motivo.caso.toLowerCase().includes(concepto.toLowerCase());
    return { titulo: yaLoDice ? May(motivo.caso) : (pre ? `${pre}${motivo.caso.charAt(0).toLowerCase()}${motivo.caso.slice(1)}` : May(motivo.caso)), valor: '', pista: null };
  }
  if (motivo.tipo === 'falta') {
    const [falta, tiene] = motivo.lado === 'a' ? [A, B] : [B, A];
    return { titulo: frase(`${falta} viene en cero y ${tiene} trae importe`), valor: 'en cero',
      pista: lados.entrePeriodos ? 'Un concepto que aparece o desaparece de un mes al otro.' : 'Puede ser un concepto que quedó sin cargar o sin informar de ese lado.' };
  }
  if (motivo.tipo === 'importe') {
    const d = motivo.importe;
    const desdeB = lados.sujeto === 'b', mas = desdeB ? d < 0 : d > 0;
    return { titulo: frase(`${desdeB ? B : A} trae ${fmt(d)} ${mas ? 'más' : 'menos'} que ${desdeB ? A : B}`), valor: `${mas ? '+' : '−'}${fmt(d)} fijo`,
      pista: lados.entrePeriodos ? 'El mismo importe en todos: puede ser una suma fija del mes.'
        : 'El mismo importe en todos: fijate si falta una suma fija de un solo lado.' };
  }
  const { lado, pct } = describirPorcentaje(motivo.razon);
  const [quien, otro] = lado === 'a' ? [A, B] : [B, A];
  const doceavo = Math.abs(Math.abs(pct) - 100 / 12) <= ANCHO_PCT;
  return {
    titulo: frase(`${quien} trae ${fmt(pct)} % ${pct > 0 ? 'más' : 'menos'} que ${otro}`),
    valor: `${pct > 0 ? '+' : '−'}${fmt(pct)} %`,
    pista: doceavo ? 'Es justo un doceavo: mirá si es un presentismo o un proporcional.'
      : lados.entrePeriodos ? 'El mismo porcentaje en todos: un aumento general da exactamente esto.'
        : 'El mismo porcentaje en todos: un aumento aplicado de un solo lado da exactamente esto.',
  };
}

// ── De cada control, sus casos ──────────────────────────────────────────────
//
// Un control nuevo se suma acá con una función que lee su resultado guardado. Sin adaptador, la pantalla
// simplemente no ofrece el bloque: no hay un default que agrupe mal.

const TAB_REP = { a: 'el Tabulado', b: 'el Reporte', sujeto: 'b' };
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

/** El caso de una fila cuyo texto empieza nombrando el concepto ("Cuota sindical (8520): liquidado…"): lo que sigue. */
const casoSinConcepto = (f) => casoDeTexto(String(f.obs ?? '').replace(new RegExp(`^${String(f.concepto || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:? ?`), ''));

const deM4p = (lados, importes, opts = {}) => ({
  lados,
  casos(results) {
    const filas = (results.filas || []).filter(f => f.alerta && !f.sinComparar && !f.aviso && f.legajo !== '' && f.legajo != null);
    return filas.flatMap(f => {
      const base = { key: String(f.legajo), id: String(f.legajo), concepto: opts.concepto?.(f) ?? '', detalle: f.obs || '' };
      // Sin la tolerancia del cliente a propósito: a quién marcar ya lo decidió este control con la suya, y el
      // mismo par puede ser en días.
      const pares = (importes?.(f) || []).filter(p => isNum(p.a) && isNum(p.b) && Math.abs(p.a - p.b) > REDONDEO_PAR);
      if (pares.length) return pares.map(p => ({ ...base, concepto: p.concepto ?? base.concepto, a: p.a, b: p.b }));
      return [{ ...base, caso: opts.caso?.(f) || f.caso || casoDeTexto(f.obs) || 'Para revisar' }];
    });
  },
});

const porCentroDeCosto = (cols, ladoTab) => (results) => (results.rows || []).flatMap(r => cols
  .filter(c => r[c.d] !== null && conDif(r[c.d]))
  .map(c => ({ key: `${r.ccCode ?? ''}|${r.ccName ?? ''}`, id: r.ccCode || r.ccName, nombre: r.ccName,
    concepto: c.label, a: r[c[ladoTab]] ?? null, b: r[c.r] ?? null })));

const catRend = (suf, label) => ({ label, d: `d${suf}`, r: `r${suf}`, t: `t${suf}`, c: `c${suf}` });
const CATS_COMUNES = [catRend('Precio', 'Precio'), catRend('Estimulo', 'Asig. estímulo'), catRend('Cargas', 'Cargas SS'),
  catRend('ProvMes', 'Prov. mes'), catRend('ProvCcss', 'Prov. CCSS mes')];

const deLegajo = (results) => {
  const keyFn = makeLegajoKey(results.legajoKeyMode);
  return (r) => ({ key: keyFn(r.legajo), id: String(r.legajo ?? ''), nombre: r.nombre || '' });
};
const pares = (rows, unidad, defs) => rows.flatMap(r => defs
  .filter(d => conDif(d.dif(r)))
  .map(d => ({ ...unidad(r), concepto: d.concepto, a: d.a(r), b: d.b(r) })));

const deVariacion = {
  lados: { a: 'este período', b: 'el anterior', entrePeriodos: true },
  casos: (results) => (results.rows || []).flatMap(r => (results.grupos || []).filter(g => conDif(r.valores[g.key]?.diff)).map(g => {
    const v = r.valores[g.key];
    return { key: String(r.legajo), id: String(r.legajo), nombre: r.nombre || '', concepto: g.label, a: v.actual ?? 0, b: v.anterior ?? 0 };
  })),
};

/** controlId → `{ lados, casos(results) }`. */
const ADAPTADORES = {
  brutos: { lados: TAB_REP, casos: (results) => pares(results.rows, deLegajo(results), [
    { concepto: 'Sueldo básico (SAL_BASE)', dif: r => r.ctrlSalBase, a: r => r.tabValSal, b: r => r.salBase },
    { concepto: 'A cuenta de futuros aumentos', dif: r => r.ctrlACuFutAumen, a: r => r.tabValAcu, b: r => r.aCuFutAumen },
  ]) },
  gs_pers: { lados: TAB_REP, casos: (results) => pares(results.rows, deLegajo(results), [
    { concepto: 'Gastos personales', dif: r => r.ctrlGtos, a: r => r.tabValGtos, b: r => r.gtos },
    { concepto: 'Descuento cochera', dif: r => r.ctrlDto, a: r => r.tabValDto, b: r => r.dto },
  ]) },
  nr: { lados: TAB_REP, casos: (results) => pares(results.rows, deLegajo(results), NR_CONCEPTS.map(c => ({
    concepto: c.label, dif: r => r.valores[c.key]?.ctrl ?? null, a: r => r.valores[c.key].tabVal, b: r => r.valores[c.key].nrVal,
  }))) },
  rend_x_ee: { lados: { a: 'el Reporte', b: 'lo calculado' }, casos: (results) => pares(results.rows, deLegajo(results), [
    { concepto: 'Costo total', dif: r => r.dif, a: r => r.repTotal, b: r => r.calcTotal },
  ]) },
  rend_vs_tabu: { lados: TAB_REP, casos: porCentroDeCosto([...CATS_COMUNES, catRend('Retiros', 'Retiros'), catRend('Fal', 'FAL')], 't') },
  rend_vs_asiento: { lados: { a: 'el asiento', b: 'el Reporte' }, casos: porCentroDeCosto(CATS_COMUNES, 'c') },
  gtn_gsma: { lados: { a: 'Net Pay', b: 'ER Net Paid' }, casos: (results) => (results.empleados || []).filter(e => conDif(e.diferencia))
    .map(e => ({ key: e.clave, id: String(e.legajo ?? e.clave), nombre: e.nombre || '', concepto: 'Neto', a: e.netPay, b: e.erNetPaid })) },
  control_netos: { lados: { a: 'lo liquidado', b: 'lo esperado' }, casos: casosDeNetos },
  novedades_liquidacion: { lados: { a: 'la novedad', b: 'la liquidación' }, casos: casosDeNovedades },
  variaciones_sueldos: deVariacion,
  variaciones_conceptos: deVariacion,
  pop_variaciones: { lados: {}, casos: (results) => (results.control?.difs || []).flatMap(d => d.campos.map(c => ({
    key: String(d.legajo), id: String(d.legajo), nombre: d.nombre || '', concepto: c.campo,
    caso: 'no coincide con el reporte de Axton', detalle: `Axton: ${c.axton}. Generado: ${c.generado}.`,
  }))) },
  cat_x_empleados: { lados: {}, casos: casosDeCategorias },

  m4p_netos: deM4p({ a: 'este mes', b: 'el mes anterior', entrePeriodos: true },
    f => (f.netoAnt ? [{ concepto: 'Neto', a: f.netoAct, b: f.netoAnt }] : [])),
  m4p_aportes: deM4p({ a: 'lo liquidado', b: 'lo esperado' }, f => (f.real && f.esp ? [
    { concepto: 'Jubilación', a: f.real.jub, b: f.esp.jub }, { concepto: 'Ley 19.032', a: f.real.ley, b: f.esp.ley },
    { concepto: 'Obra social', a: f.real.os, b: f.esp.os }].filter(p => Math.abs(p.a - p.b) > 1) : [])),
  m4p_vacaciones: deM4p({ a: 'lo pagado', b: 'lo descontado' }, f => [{ concepto: 'Días de vacaciones', a: f.pag, b: f.des }]),
  m4p_aportes_sac: deM4p({ a: 'Meta4', b: 'lo esperado' }, f => [{ concepto: 'Base del SAC', a: f.baseM4, b: f.baseEsp }],
    { caso: f => (f.dias ? null : 'SAC sin días del semestre para calcular la base') }),
  m4p_siradig: deM4p({}, null, { concepto: f => f.rubro || '' }),
  m4p_cargas_familia: deM4p({ a: 'lo computado', b: 'lo que corresponde' }),
  m4p_novedades: deM4p({}, null, { concepto: f => f.novedad || '',
    caso: f => (f.valor === null ? 'novedad cargada a un legajo sin ninguna paga en el mes' : 'novedad cargada y no liquidada') }),
  m4p_forzados: deM4p({}, null, { concepto: f => f.concepto || '',
    caso: f => (f.cargado === null ? 'valor cargado vacío o ilegible' : 'valor cargado distinto de lo liquidado en cada paga del mes') }),
  m4p_negativos: deM4p({}, null, { concepto: f => f.concepto || f.columna || '' }),
  m4p_desglosada: deM4p({ a: 'la desglosada', b: 'lo liquidado' }, f => [{ concepto: 'Neto', a: f.netoDesglosada, b: f.netoLiquidado }]),
  m4p_contribuciones: deM4p({ a: 'lo liquidado', b: 'lo esperado' }, f => [{ a: f.liquidado, b: f.esperado }], { concepto: f => f.concepto || '',
    // Los que pasaron del mismo porcentaje al mismo porcentaje son un cambio, no varios: acá los dos valores SON el motivo.
    caso: f => (/: (.+ el mes anterior y .+? este mes)/.exec(f.obs || '')?.[1]
      ?? (/entra este mes con/.test(f.obs || '') ? 'entra este mes con otro porcentaje que el resto' : casoSinConcepto(f))) }),
  m4p_ausentismo: deM4p({ a: 'lo liquidado', b: 'lo cargado' }, f => [{ a: f.liquidado, b: f.cargado }], { concepto: f => f.novedad || '',
    caso: f => (f.noComparable ? 'cargado y no se pudo comparar contra lo liquidado'
      : f.liquidado === null ? (f.sugerencia === 'real' ? 'cargado y la liquidación del mes no lo tomó' : 'cargado y el legajo no tiene pagas en el mes')
        : f.cargado === null ? `liquidado sin novedad cargada${f.sugerencia === 'explicado' ? ', probablemente explicado' : ''}` : null) }),
  m4p_planilla_novedades: deM4p({ a: 'lo cargado', b: 'la planilla' }, f => (f.diferencia ? [{ a: f.cargado, b: f.planilla }] : []), { concepto: f => f.concepto || '' }),
  m4p_planilla_ausencias: deM4p({ a: 'lo cargado', b: 'la planilla' }, f => (f.diferencia ? [{ a: f.cargado, b: f.planilla }] : []), { concepto: f => f.concepto || '' }),
  m4p_acreditacion: deM4p({ a: 'lo acreditado', b: 'el neto' }, f => (f.diferencia ? [{ concepto: 'Neto', a: f.acreditado, b: f.neto }] : [])),
  m4p_bancarios: deM4p({}),
  m4p_dotacion: deM4p({}),
  m4p_sobregiros: deM4p({}, null, { caso: f => (f.saldo < 0 ? 'se recuperó de más' : null) }),
  m4p_vencimientos: deM4p({}),
  m4p_netos_imposibles: deM4p({}),
};

/** EE x CATEG compara textos: el motivo es el par de valores que se repite ("Convenio: dice A y el Tabulado B"). */
function casosDeCategorias(results) {
  const persona = (r) => ({ key: String(r.id), id: String(r.id), nombre: [r.apellido, r.nombre].filter(Boolean).join(' ') });
  const dice = (v) => (v ? `"${v}"` : 'nada');
  return [
    ...(results.fieldDiscrepancies || []).flatMap(r => (r.diffs || []).map(d => ({
      ...persona(r), concepto: d.label, caso: `el Reporte dice ${dice(d.cat)} y el Tabulado ${dice(d.tab)}`,
    }))),
    ...(results.missingInTab || []).map(r => ({ ...persona(r), caso: 'Está en el Reporte y falta en el Tabulado' })),
    ...(results.missingInCat || []).map(r => ({ ...persona(r), caso: 'Está en el Tabulado y falta en el Reporte' })),
  ];
}

/** Netos: si el control ya sabe qué rubro lo causa, ése es el motivo; si no, lo que quedó sin explicar. */
function casosDeNetos(results) {
  const keyFn = makeLegajoKey(results.legajoKeyMode);
  const varias = (results.empresas || []).length > 1;
  return (results.rows || []).filter(r => r.residuo !== null && isDiff(r.residuo, results.tolerancia)).map(r => ({
    key: varias ? `${r.empresa}|${keyFn(r.legajo)}` : keyFn(r.legajo), id: String(r.legajo), nombre: r.nombre || '',
    concepto: 'Neto', a: r.netoAjustado, b: r.netoAjustado === null ? null : r.netoAjustado - r.residuo,
    caso: r.escalaOk === false ? 'básico fuera de la escala del convenio'
      : results.topeUsado === null && r.excedenteTope > REDONDEO_TOPE ? 'supera el tope de aportes y el tope no está declarado'
        : r.perfilJubilado && !r.jubilado ? 'aporta como jubilado y no está confirmado como tal' : null,
  }));
}

function casosDeNovedades(results) {
  const nada = new Set(results.legajosSinNadaComparado || []);
  return (results.filas || []).flatMap(f => {
    const base = { key: f.clave, id: f.clave, nombre: f.nombre || '', concepto: f.rotulo || f.codigo };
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
  return { ...r, unit: summary.unit, lados: ad.lados,
    motivos: r.motivos.map((m, i) => ({ id: `m${i}`, ...m, ...textoDeMotivo(m, ad.lados) })) };
}

/** Los controles que saben agruparse (para el test que recorre el registry). */
export const CONTROLES_CON_MOTIVOS = Object.keys(ADAPTADORES);
