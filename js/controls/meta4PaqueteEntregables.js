// meta4PaqueteEntregables.js — Controles 09, 11 y 22 del paquete de Meta4
//
// La lógica viene de `correr_entregables_v3.py` (carpeta de Migraciones, fuera
// de este repo): la capa "entregables" del script general de controles ADP,
// que corre sobre el mismo paquete del portero. Acá está reescrita en JS:
//
//   09 Novedades cargadas contra liquidadas (`c09_novedades`)
//   11 Valores forzados y permanentes (`c11_forzados`)
//   22 Contabilidad desglosada (`c22_desglosada`)
//
// Este archivo NO importa `meta4Paquete.js` (ése lo importa a éste, para sumar
// las necesidades y envolver cada cálculo): acá viven sólo las cuentas. Cada
// `calcular…` recibe el paquete ya armado (`armarPaquete`), el período y las
// notas de contexto, y devuelve el resultado con la misma forma que los demás
// controles del paquete (`filas`, `notas`, `conteos`).
//
// Reglas que no se pueden perder (criterios de Guille del 04/12/2026, anexo de
// la spec del paquete, §5 y §6):
//   · 09: la novedad se busca en los conceptos que la USAN EN SU FÓRMULA (y en
//     ella misma). Por nombre de concepto acertaba 5 de 16. Sin las fórmulas
//     vigentes el control no corre y lo dice.
//   · 11: el valor cargado se compara POR PAGA, nunca contra la suma del mes
//     (sumando dos quincenas el sueldo sale al doble), y sin retroactivos. Es
//     la excepción escrita a "sumar por legajo". Un valor cargado que no se usa
//     es un aviso por concepto, no una alerta por legajo. Tampoco es una
//     alerta por legajo el que Meta4 calcula con otros conceptos y no coincide
//     en ningún legajo (Guille, 24/12/2026).
//   · 22: debe = haber por fecha de pago, y la línea del neto de la desglosada
//     contra el neto liquidado, por legajo y pago. Una paga que no está en la
//     desglosada es un aviso. Falta el lector del asiento que se entrega al
//     cliente: se dice siempre.
//
// El importe de un concepto se busca por su columna del acumulado (la del
// catálogo de conceptos del paquete), porque el acumulado se guarda sumado por
// columna. Los conceptos que no tienen columna y se guardan por número de
// concepto (filas del acumulado por concepto, RC) se leen aparte, en el 09 y en
// el 11, igual que el script.

import { fechaPaquete, numPaquete } from '../parsers/meta4PaqueteParser.js';
import { legajosDeFilas } from './consolidate.js';
import { formatAmount as fmtNum } from '../utils/currency.js';

/** Dos importes que tienen que ser iguales (un centavo). */
const TOL_IGUAL = 0.01;
/** Debe contra haber de una paga: redondeo de una base que guarda 4 decimales. */
export const TOL_BALANCE = 1;
/** Un importe liquidado menor que esto es "no se liquidó" (09). */
const TOL_LIQUIDADO = 0.001;
/** Cuántos legajos se nombran en el aviso de un valor que no se usa (11). */
const MAX_LEGAJOS_AVISO = 40;
/** Con cuántos legajos se puede decir que un valor cargado no es el que se paga (11): con uno o dos, que ninguno coincida no dice nada. */
const MIN_LEGAJOS_CALCULADO = 3;
/** Concepto del neto cuando el cliente no tiene cargado otro (parámetro neto_por_concepto). */
const CONCEPTO_NETO = '9000';

const FALTA_ASIENTO = '[FALTA: lector del asiento que se entrega al cliente (formato propio de cada cliente); hoy se controla sólo la desglosada de la base]';

const idNum = (v) => String(v ?? '').trim().replace(/\.0+$/, '');
const esNumero = (id) => /^-?\d+$/.test(id);
const ultimoDia = (period) => {
  const [a, m] = period.split('-').map(Number);
  return `${period}-${String(new Date(Date.UTC(a, m, 0)).getUTCDate()).padStart(2, '0')}`;
};
/** Redondeo a centavos sin el residuo del float (igual que en meta4Paquete.js). */
const centavos = (v) => {
  const s = v < 0 ? -1 : 1;
  return (s * Math.round(Number((Math.abs(v) * 100).toPrecision(12)))) / 100 || 0;
};
/**
 * Un importe o una diferencia sin el residuo del float, con 6 decimales (la
 * base guarda 4): es lo que se compara contra las tolerancias, para que dé lo
 * mismo que el script, que compara en decimal exacto SIN redondear a centavos
 * (0,07 contra 0,06 es una diferencia de un centavo justo, no de un centavo y
 * un pelo). `centavos` queda sólo para mostrar.
 */
const exacto = (v) => Math.round(v * 1e6) / 1e6 || 0;
const plural = (n, uno, muchos) => `${n} ${n === 1 ? uno : muchos}`;
const porNumero = (a, b) => Number(a) - Number(b) || String(a).localeCompare(String(b));

/** "1234 NOMBRE DEL CONCEPTO" (o sólo el número si no está en el catálogo). */
const conNombre = (p, id) => `${id} ${p.nombreConcepto(id)}`.trim();

/**
 * Las pagas de un legajo en el mes: una por fecha de pago y de imputación (si
 * la paga vino partida en dos tipos de pago, se suman). `retro` = imputada a
 * un mes anterior al controlado.
 */
function pagasDelMes(p, leg, period) {
  const out = new Map();
  const paga = (t) => {
    const imput = t.imput || t.pago;
    const k = `${t.pago}|${imput}`;
    if (!out.has(k)) out.set(k, { pago: t.pago, imput, retro: imput.slice(0, 7) < period, cols: new Map(), concs: new Map() });
    return out.get(k);
  };
  for (const t of p.entradas(leg, period)) {
    const cols = paga(t).cols;
    for (const [c, v] of t.cols) cols.set(c, (cols.get(c) || 0) + v);
  }
  // Lo guardado por número de concepto (sin columna) entra en la misma paga.
  for (const t of p.entradasRc(leg, period)) {
    const concs = paga(t).concs;
    for (const [c, v] of t.concs) concs.set(c, (concs.get(c) || 0) + v);
  }
  return [...out.values()].sort((a, b) => `${a.pago}|${a.imput}`.localeCompare(`${b.pago}|${b.imput}`));
}

/** Importe de un concepto en una paga (por su columna y por número de concepto), o null si la paga no lo tiene. */
function importeEnPaga(paga, col, idc) {
  const porColumna = !!col && paga.cols.has(col), porConcepto = paga.concs.has(idc);
  if (!porColumna && !porConcepto) return null;
  return (porColumna ? paga.cols.get(col) : 0) + (porConcepto ? paga.concs.get(idc) : 0);
}

/** ¿El concepto se guarda en el acumulado? (tiene columna, o filas por número de concepto). */
const seGuarda = (p, idc) => !!p.colConcepto(idc) || p.conceptosRc.has(idc);

/** Legajos con alguna paga en el mes, por columna o por número de concepto. */
const conPagaEnElMes = (p, period) => new Set([...p.liquidados(period), ...p.legajosRc(period)]);

/**
 * Con corte por empresa: ¿el legajo es de otra empresa de la base al cierre del
 * mes? (Las novedades y los valores cargados vienen de toda la base; lo de otra
 * empresa no es de esta corrida.) Sin historia de empresas no se puede saber y
 * el legajo se queda.
 */
function esDeOtraEmpresa(p, leg, period) {
  if (!p.empresasSel.length) return false;
  const emp = p.empresaEl(leg, ultimoDia(period));
  return emp !== null && !p.empresasSel.includes(emp);
}

// ── Qué necesita cada control ────────────────────────────────────────────────

/**
 * Lo que `evaluarNecesidades` (meta4Paquete.js) lee para decir si cada control
 * puede correr con el paquete que llegó. Mismo formato que `NECESIDADES`.
 */
export const NECESIDADES_ENTREGABLES = {
  // 09: sin las fórmulas vigentes no hay mapeo novedad → conceptos, y sin
  // mapeo el control no sirve (por nombre acertaba 5 de 16): no corre.
  m4p_novedades: {
    tablas: ['acumulado_largo', 'conceptos', 'val_incidencia', 'formulas_vigentes'], meses: 1, anclas: [],
    opcionales: [], pide: [], archivos: [],
  },
  // 11: sin fases_alta compara los valores de todas las fases de alta.
  m4p_forzados: {
    tablas: ['acumulado_largo', 'conceptos', 'val_fase_alta'], meses: 1, anclas: [], tambienLee: ['formulas_vigentes'],
    opcionales: [
      { tabla: 'fases_alta', falta: p => !p.tablas.fases_alta,
        sinElla: 'no sabe cuál es la fase de alta vigente: compara también los valores cargados en fases de alta viejas (reingresos)' },
    ],
    pide: [], archivos: [],
  },
  // 22: el neto es el 9000 o el concepto del parámetro neto_por_concepto.
  m4p_desglosada: {
    tablas: ['acumulado_largo', 'conceptos', 'contab_desg'], meses: 1, anclas: ['neto'],
    opcionales: [], pide: ['neto'], archivos: [],
  },
};

export const TITULOS_ENTREGABLES = {
  m4p_novedades: 'Novedades cargadas contra liquidadas',
  m4p_forzados: 'Valores forzados y permanentes',
  m4p_desglosada: 'Contabilidad desglosada',
};

// ── 09 Novedades cargadas contra liquidadas ─────────────────────────────────

/**
 * Novedad → conceptos que la usan en su fórmula vigente (`mapeo_novedades` del
 * script): en la fórmula de cada concepto, toda referencia `#1234` o `@1234` a
 * otro concepto. Los comentarios ('…) y los datos del sistema (`##60`, `@@74`)
 * no cuentan.
 *
 * @returns {{ mapa: Map<string, Set<string>>, sinNumero: number }}
 */
export function mapeoNovedades(p) {
  const formulas = new Map();
  let sinNumero = 0;
  for (const r of p.tablas.formulas_vigentes || []) {
    const id = idNum(r.ID_CONCEPTO);
    if (!esNumero(id)) { sinNumero++; continue; }
    formulas.set(id, `${formulas.get(id) || ''} ${String(r.LONG_INFO ?? '')}`);
  }
  const mapa = new Map();
  for (const [idc, crudo] of formulas) {
    const txt = crudo.replace(/'[^\n]*/g, ' ').replace(/##\d+|@@\d+/g, ' ');
    for (const m of txt.matchAll(/[#@](\d+)/g)) {
      const ref = String(Number(m[1]));
      if (ref === idc) continue;
      if (!mapa.has(ref)) mapa.set(ref, new Set());
      mapa.get(ref).add(idc);
    }
  }
  return { mapa, sinNumero };
}

/** Los conceptos que son un total (los que las normas ligan a uno) y los del neto, los aportes y el SAC del mes. */
const idsDeTotales = (p) => new Set([
  ...(p.tablas.normas || []).filter(r => String(r.ID_TOTAL ?? '').trim()).map(r => idNum(r.ID_CONCEPTO)),
  ...['neto', 'ganancias', 'jub', 'ley', 'os', 'sac'].flatMap(a => p.idsAncla(a)),
]);

/**
 * Dónde se busca lo liquidado de una novedad: en ella misma y en los conceptos
 * que la usan. Si uno de ésos no se guarda en el acumulado (un precio
 * intermedio), se sigue a los que lo usan a él hasta uno que sí se guarde (PGI:
 * indicador → precio de la guardia, sin columna → guardia pasiva). Sólo se sigue
 * si ni ella ni ninguno de los que la usan se guarda: con uno guardado ya hay
 * dónde mirar, y seguir de largo llegaría a un concepto general y taparía una
 * novedad sin liquidar. Por lo mismo no se llega a un total ni al neto, que tienen
 * importe siempre, y sin `rl_columnas` no se sigue: ahí no se distingue el
 * concepto que no se guarda del que no cobró nadie.
 *
 * @returns {Map<string, string[]>} concepto → los conceptos sin guardar por los que se llegó (vacío = directo)
 */
function dondeBuscar(p, mapa, idn) {
  const out = new Map([[idn, []]]);
  let paso = [idn];
  const seguir = !p.colsRlDerivadas && ![idn, ...(mapa.get(idn) || [])].some(c => seGuarda(p, c));
  const totales = seguir ? idsDeTotales(p) : null;
  while (paso.length) {
    const sigue = [];
    for (const desde of paso) {
      const camino = desde === idn ? [] : [...out.get(desde), desde];
      for (const c of mapa.get(desde) || []) {
        if (out.has(c)) continue;              // ya visto: una fórmula puede volver a un concepto anterior
        if (desde !== idn && totales.has(c)) continue;
        out.set(c, camino);
        if (seguir && !seGuarda(p, c)) sigue.push(c);
      }
    }
    paso = sigue;
  }
  return out;
}

/**
 * 09: cada novedad cargada para el mes (vigencia que toca el mes, valor
 * distinto de cero) tiene que tener importe en alguno de los conceptos que la
 * usan en su fórmula (`dondeBuscar`), o en ella misma, sumando todas las pagas
 * del mes del legajo. Una novedad cargada a un legajo sin ninguna paga en el mes sale
 * aparte.
 */
export function calcularNovedades(p, period, notasBase = []) {
  const ini = `${period}-01`, fin = ultimoDia(period);
  const { mapa, sinNumero } = mapeoNovedades(p);
  const liquidados = conPagaEnElMes(p, period);

  const nov = new Map();             // 'legajo|novedad' → { leg, idn, valor, ini, fin, filas }
  const sinPaga = new Map();         // legajo → Set(novedad)
  const cont = { fueraDelMes: 0, enCero: 0, ilegibles: 0, sinInicio: 0, otraEmpresa: 0 };
  for (const r of p.tablas.val_incidencia || []) {
    const i = fechaPaquete(r.FEC_INICIO), f = fechaPaquete(r.FEC_FIN);
    const idn = idNum(r.ID_CONCEPTO);
    if (!esNumero(idn)) { cont.ilegibles++; continue; }
    // Sin fecha de inicio (vacía o ilegible) no se sabe si es del mes: se cuenta y se dice.
    if (!i) { cont.sinInicio++; continue; }
    if (i > fin || (f && f < ini)) { cont.fueraDelMes++; continue; }
    const crudo = String(r.VALOR ?? '').trim();
    const val = crudo === '' ? 0 : numPaquete(crudo);      // sin valor cargado: no hay nada que liquidar
    if (val === null) { cont.ilegibles++; continue; }      // un valor que no se puede leer no es cero: se cuenta y se dice
    if (val === 0) { cont.enCero++; continue; }
    const leg = p.keyFn(r.ID_EMPLEADO);
    if (!liquidados.has(leg)) {
      if (esDeOtraEmpresa(p, leg, period)) { cont.otraEmpresa++; continue; }
      if (!sinPaga.has(leg)) sinPaga.set(leg, new Set());
      sinPaga.get(leg).add(idn);
      continue;
    }
    const k = `${leg}|${idn}`;
    if (!nov.has(k)) nov.set(k, { leg, idn, valor: 0, ini: i, fin: f, sinFin: false, filas: 0 });
    const x = nov.get(k);
    x.valor += val;
    if (i < x.ini) x.ini = i;
    if (!f) x.sinFin = true; else if (!x.fin || f > x.fin) x.fin = f;
    x.filas++;
  }

  const filas = [];
  const sinMapeo = new Map();        // novedad → cuántas veces
  const evaluados = new Set();
  let novedades = 0, sinLiquidar = 0;
  const orden = [...nov.values()].sort((a, b) => String(a.leg).localeCompare(String(b.leg), 'es', { numeric: true }) || porNumero(a.idn, b.idn));
  for (const x of orden) {
    const usan = mapa.get(x.idn);
    if (!usan?.size && !seGuarda(p, x.idn)) {
      // Ningún concepto la usa y ella no graba en el acumulado: no hay contra qué comparar.
      sinMapeo.set(x.idn, (sinMapeo.get(x.idn) || 0) + 1);
      continue;
    }
    novedades++;
    evaluados.add(x.leg);
    const caminos = dondeBuscar(p, mapa, x.idn);
    const buscados = [...caminos.keys()].sort(porNumero);
    const conImporte = [], encontrados = [];
    const pagasLeg = pagasDelMes(p, x.leg, period);
    for (const c of buscados) {
      const col = p.colConcepto(c);
      const v = exacto(pagasLeg.reduce((s, paga) => s + (importeEnPaga(paga, col, c) || 0), 0));
      if (Math.abs(v) > TOL_LIQUIDADO) { conImporte.push(`${c}: ${fmtNum(centavos(v))}`); encontrados.push(c); }
    }
    const falta = conImporte.length === 0;
    if (falta) sinLiquidar++;
    // Si no está en ninguno de los que la usan directo, se dice por qué concepto se la encontró.
    const porOtro = encontrados.every(c => caminos.get(c).length) ? encontrados : [];
    filas.push({
      legajo: x.leg, novedad: conNombre(p, x.idn), valor: centavos(x.valor),
      vigencia: `${x.ini} a ${x.sinFin ? 'sin fin' : x.fin}`,
      buscados: buscados.join(', '), liquidado: conImporte.join('; '),
      alerta: falta, sugerencia: falta ? 'real' : null,
      obs: falta ? `Novedad ${conNombre(p, x.idn)} cargada y no liquidada: ninguno de sus conceptos (${buscados.join(', ')}) tiene importe en las pagas del mes.`
        : porOtro.map(c => `Se encontró liquidada en ${conNombre(p, c)}, que la toma a través de ${caminos.get(c).map(i => conNombre(p, i)).join(' y ')} (no se guarda en el acumulado).`).join(' '),
    });
  }
  for (const [leg, ids] of [...sinPaga].sort((a, b) => String(a[0]).localeCompare(String(b[0]), 'es', { numeric: true }))) {
    evaluados.add(leg);
    filas.push({
      legajo: leg, novedad: [...ids].sort(porNumero).map(i => conNombre(p, i)).join(', '), cuales: [...ids].sort(porNumero).map(i => conNombre(p, i)), valor: null, vigencia: '', buscados: '', liquidado: '',
      alerta: true, sugerencia: null, obs: 'Novedad cargada para el mes a un legajo sin ninguna paga en el mes.',
    });
  }

  const notas = [...notasBase];
  notas.push(`${plural(novedades, 'novedad cargada', 'novedades cargadas')} para el mes en ${plural(new Set(orden.map(x => x.leg)).size, 'legajo liquidado', 'legajos liquidados')}; `
    + `${sinLiquidar} sin liquidar; ${plural(sinPaga.size, 'legajo', 'legajos')} con novedad y sin paga.`);
  notas.push('La novedad se busca en los conceptos que la usan en su fórmula vigente (formulas_vigentes) y en ella misma, sumando todas las pagas del mes; si uno de esos conceptos no se guarda en el acumulado, en los que lo usan a él. '
    + `Novedades sin ningún concepto que las use ni columna propia (no evaluables): ${[...sinMapeo].sort((a, b) => porNumero(a[0], b[0])).map(([i, n]) => `${conNombre(p, i)} (${n})`).join(', ') || 'ninguna'}.`);
  notas.push(`De val_incidencia no entraron: ${cont.fueraDelMes} con vigencia fuera del mes, ${cont.enCero} con valor cero o vacío, `
    + `${cont.sinInicio} sin fecha de inicio (vacía o ilegible) y ${cont.ilegibles} con el concepto o el valor ilegible.`);
  if (cont.sinInicio) notas.push(`${plural(cont.sinInicio, 'novedad', 'novedades')} de val_incidencia con la fecha de inicio vacía o ilegible no se ${cont.sinInicio === 1 ? 'pudo' : 'pudieron'} controlar: no se sabe si ${cont.sinInicio === 1 ? 'es' : 'son'} del mes.`);
  if (cont.ilegibles) notas.push(`${plural(cont.ilegibles, 'fila', 'filas')} de val_incidencia con el concepto o el valor ilegible quedaron afuera (no se toman como cero).`);
  if (sinNumero) notas.push(`${plural(sinNumero, 'fila', 'filas')} de formulas_vigentes sin número de concepto quedaron afuera del mapeo.`);
  if (cont.otraEmpresa) notas.push(`${plural(cont.otraEmpresa, 'novedad', 'novedades')} de legajos de otra empresa de la base quedaron afuera.`);
  notas.push('[FALTA: dónde guarda Meta4 la cantidad liquidada de una novedad y qué marca una fórmula forzada: hoy se controla que se liquidó, no por cuánto]');
  return {
    controlId: 'm4p_novedades', period, filas, notas, parametrosCliente: [],
    fichas: [
      { label: 'Novedades evaluadas', value: novedades, sub: 'legajo y novedad, con valor y vigentes en el mes' },
      { label: 'Sin liquidar', value: sinLiquidar, tone: sinLiquidar ? 'warn' : undefined },
      { label: 'Legajos sin paga', value: sinPaga.size, sub: 'con novedad cargada', tone: sinPaga.size ? 'warn' : undefined },
    ],
    legajosAlerta: legajosDeFilas(filas),
    conteos: { evaluados: evaluados.size, alertas: new Set(filas.filter(f => f.alerta).map(f => f.legajo)).size,
      novedades, sinLiquidar, sinPaga: sinPaga.size, noEvaluables: sinMapeo.size },
  };
}

// ── 11 Valores forzados y permanentes ───────────────────────────────────────

/**
 * Los conceptos que Meta4 calcula con OTROS conceptos en vez de pagar el valor
 * cargado (11). Se sigue lo que la fórmula devuelve (`acaba(…)`) por sus
 * variables, y alcanza con un camino que llegue a otro concepto sin pasar por el
 * valor cargado: la de DLA arranca con él y después lo pisa. Lo que sólo decide si
 * paga (`si … entonces`, `mientras`) no cuenta, y una cuenta sobre el propio valor
 * (proporcional a días) tampoco. Sin fórmulas en el paquete, ninguno.
 */
export function calculadosConOtros(p) {
  const textos = new Map();
  for (const r of p.tablas.formulas_vigentes || []) {
    const id = idNum(r.ID_CONCEPTO);
    if (esNumero(id)) textos.set(String(Number(id)), `${textos.get(String(Number(id))) || ''}${String(r.LONG_INFO ?? '')}`);
  }
  return new Set([...textos].filter(([id, texto]) => devuelveOtro(texto, id)).map(([id]) => id));
}

/** Lo que hay desde `desde` hasta el paréntesis que cierra (dos `acaba(…)` pueden venir pegados en un renglón). */
function entreParentesis(texto, desde) {
  let abiertos = 1, i = desde;
  for (; i < texto.length && abiertos; i++) abiertos += texto[i] === '(' ? 1 : texto[i] === ')' ? -1 : 0;
  return texto.slice(desde, abiertos ? i : i - 1);
}

/** ¿Algún camino de la fórmula devuelve una cuenta con otro concepto y sin el propio? */
function devuelveOtro(texto, id) {
  const cuenta = texto.replace(/\r\n?/g, '\n').replace(/'[^\n]*/g, ' ').replace(/##\d+|@@\d+/g, ' ').toLowerCase()
    .replace(/(?<![\p{L}\w])(?:fin|end)[ \t]*(?:si|if)(?![\p{L}\w])/gu, '\n')     // antes que nada: `fin si` no abre una condición
    .replace(/(?<![\p{L}\w])(?:si|if)(?![\p{L}\w])[\s\S]*?(?<![\p{L}\w])(?:entonces|then)(?![\p{L}\w])/gu, '\n')
    .replace(/(?<![\p{L}\w])(?:mientras|desde|hasta)(?![\p{L}\w])[^\n]*/gu, '\n');
  const asignado = new Map();        // variable → lo que se le asigna, una vez por renglón
  for (const m of cuenta.matchAll(/(?<![\p{L}\w.#@\]])([\p{L}_][\p{L}\w]*)[ \t]*=([^\n]*)/gu)) asignado.set(m[1], [...(asignado.get(m[1]) || []), m[2]]);
  // `sin`: hay un camino que no pasa por el valor cargado; `otro`: y ese camino usa otro concepto.
  const mirar = (expr, vistas) => {
    const refs = [...expr.matchAll(/[#@](\d+)/g)].map(m => String(Number(m[1])));
    if (refs.includes(id) || expr.includes('val_fase_alta')) return { sin: false, otro: false };
    let otro = refs.length > 0;
    for (const [v] of expr.matchAll(/(?<![\p{L}\w.#@])[\p{L}_][\p{L}\w]*/gu)) {
      if (v === 'resultado' && !asignado.has(v)) return { sin: false, otro: false };   // lo que ya valía: el valor cargado
      if (!asignado.has(v)) continue;                                   // una función o un dato de otra tabla
      if (vistas.includes(v)) return { sin: false, otro: false };       // se rehace desde ella misma: arrastra lo que valía
      const caminos = asignado.get(v).map(e => mirar(e, [...vistas, v]));
      if (!caminos.some(c => c.sin)) return { sin: false, otro: false };
      otro ||= caminos.some(c => c.otro);
    }
    return { sin: true, otro };
  };
  // Lo que devuelve: cada `acaba(…)` y lo que se asigna al resultado o al propio concepto.
  const propio = new RegExp(`[#@]0*${id}[ \\t]*=([^\\n]*)`, 'g');
  const acabas = [...cuenta.matchAll(/(?<![\p{L}\w])acaba[ \t]*\(/gu)].map(m => entreParentesis(cuenta, m.index + m[0].length));
  return [...acabas, ...[...cuenta.matchAll(propio)].map(m => m[1])].concat(asignado.get('resultado') || []).some(e => mirar(e, []).otro);
}

/**
 * 11: el valor cargado a mano en la fase de alta vigente (típicamente el
 * sueldo) contra lo liquidado en CADA PAGA del mes en la que el valor está
 * vigente, sin retroactivos. Alcanza con que una paga lo tenga igual. Si
 * ninguna paga tiene importe en ese concepto, el valor no se usa: sale como un
 * aviso por concepto.
 *
 * También es un aviso por concepto, y no una alerta por legajo, el valor que
 * Meta4 calcula con otros conceptos y no coincide en NINGÚN legajo (DLA: el
 * sueldo cargado, que la fórmula rehace desde la Compensación Total). Tienen que
 * ser al menos MIN_LEGAJOS_CALCULADO con el valor cargado desde antes del mes. Los
 * cargados en el mes se siguen marcando: puede ser un aumento que no llegó a la
 * liquidación. Cada legajo conserva su fila, con lo cargado y lo liquidado.
 */
export function calcularForzados(p, period, notasBase = []) {
  const ini = `${period}-01`, fin = ultimoDia(period);
  // Fase de alta vigente de cada legajo: la de alta más nueva que no terminó antes del mes
  // ni empieza después (un reingreso posterior ya puede estar en el paquete).
  const fase = new Map();
  for (const [leg, fs] of p.fases) {
    for (const f of fs) {
      if (!f.alta || f.alta > fin || (f.baja && f.baja < ini)) continue;
      if (!fase.has(leg) || f.alta > fase.get(leg)) fase.set(leg, f.alta);
    }
  }
  const liquidados = conPagaEnElMes(p, period);
  const pagasDe = new Map();
  const pagas = (leg) => {
    if (!pagasDe.has(leg)) pagasDe.set(leg, pagasDelMes(p, leg, period).filter(x => !x.retro));
    return pagasDe.get(leg);
  };
  const cont = {};
  const contar = (k) => { cont[k] = (cont[k] || 0) + 1; };
  const unidades = new Set();
  const sinUso = new Map();          // concepto → [{ leg, val }]
  const noComparables = new Map();   // concepto que no se guarda en el acumulado → cuántos valores
  const sinValor = new Set();        // legajos con un valor cargado vacío o ilegible
  const distintosDe = new Map();     // concepto → sus filas distintas de lo liquidado
  const coincide = new Set();        // conceptos con algún valor cargado igual a lo liquidado (en cero no cuenta)
  const filas = [];
  for (const r of p.tablas.val_fase_alta || []) {
    const leg = p.keyFn(r.ID_EMPLEADO);
    const idc = idNum(r.ID_CONCEPTO);
    const i = fechaPaquete(r.FEC_INICIO), f = fechaPaquete(r.FEC_FIN);
    if (!esNumero(idc)) { contar('concepto ilegible'); continue; }
    if (!i || i > fin || (f && f < ini)) { contar('no vigente en el mes'); continue; }
    if (!liquidados.has(leg)) { contar('legajo sin paga en el mes'); continue; }
    if (fase.has(leg) && fechaPaquete(r.FEC_ALTA_EMPLEADO) !== fase.get(leg)) { contar('fase de alta vieja'); continue; }
    const val = numPaquete(r.VALOR);
    if (val === null) {
      // No hay contra qué comparar y no se toma como cero: sale con el legajo, para revisar.
      contar('valor vacío o ilegible (no se toma como cero)');
      unidades.add(leg);
      sinValor.add(leg);
      const crudo = String(r.VALOR ?? '').trim();
      filas.push({ legajo: leg, concepto: conNombre(p, idc), cargado: null, desde: i, liquidado: '', alerta: true, sugerencia: null,
        obs: `Valor cargado vacío o ilegible en ${conNombre(p, idc)}${crudo ? ` ("${crudo}")` : ''}: no se pudo comparar contra lo liquidado.` });
      continue;
    }
    const col = p.colConcepto(idc);
    if (!seGuarda(p, idc)) {
      contar('concepto sin columna en el acumulado (no comparable)');
      noComparables.set(idc, (noComparables.get(idc) || 0) + 1);
      continue;
    }
    // Pagas del mes (sin retroactivos) en las que el valor está vigente.
    const enVigencia = pagas(leg).filter(x => x.imput >= i && (!f || x.imput <= f));
    if (!enVigencia.length) { contar('sin paga del mes dentro de la vigencia'); continue; }
    unidades.add(leg);
    const porPaga = enVigencia.map(x => ({ pago: x.pago, v: importeEnPaga(x, col, idc) }));
    const detalle = porPaga.map(x => `paga ${x.pago}: ${x.v === null ? 'sin importe' : fmtNum(centavos(x.v))}`).join('; ');
    const base = { legajo: leg, concepto: conNombre(p, idc), cargado: centavos(val), desde: i, liquidado: detalle, sugerencia: null };
    if (porPaga.some(x => x.v !== null && Math.abs(exacto(x.v - val)) <= TOL_IGUAL)) {
      contar('igual');
      if (exacto(val) !== 0) coincide.add(idc);
      filas.push({ ...base, alerta: false, obs: '' });
      continue;
    }
    if (porPaga.every(x => x.v === null || exacto(x.v) === 0)) {
      if (exacto(val) === 0) { contar('igual'); filas.push({ ...base, alerta: false, obs: '' }); continue; }
      contar('cargado y no usado');
      if (!sinUso.has(idc)) sinUso.set(idc, []);
      sinUso.get(idc).push({ leg, val, desde: i });
      continue;
    }
    contar('distinto');
    const fila = { ...base, alerta: true, obs: `Valor cargado en ${conNombre(p, idc)} (desde ${i}) distinto de lo liquidado en cada paga del mes.` };
    filas.push(fila);
    if (!distintosDe.has(idc)) distintosDe.set(idc, []);
    distintosDe.get(idc).push(fila);
  }
  // El valor que Meta4 calcula con otros conceptos y no coincide en ningún legajo: un aviso por concepto.
  const calculados = calculadosConOtros(p);
  const nuncaCoincide = [...distintosDe].map(([idc, fs]) => [idc, fs.filter(x => x.desde < ini)])
    .filter(([idc, fs]) => calculados.has(String(Number(idc))) && !coincide.has(idc) && new Set(fs.map(x => x.legajo)).size >= MIN_LEGAJOS_CALCULADO)
    .sort((a, b) => porNumero(a[0], b[0]));
  let enAvisos = 0;
  for (const [idc, fs] of nuncaCoincide) {
    enAvisos += fs.length;
    for (const x of fs) Object.assign(x, { alerta: false, obs: 'Distinto de lo liquidado, como en todos los legajos: ver el aviso de este concepto.' });
    filas.push({
      legajo: '', quien: `Concepto ${conNombre(p, idc)}`, concepto: conNombre(p, idc), cargado: null, desde: fs.map(x => x.desde).sort()[0],
      liquidado: 'distinto de lo cargado en todos los legajos', alerta: false, aviso: true, sugerencia: null,
      obs: `Valor cargado a ${new Set(fs.map(x => x.legajo)).size} legajos desde antes de este mes y no coincide con lo liquidado en ninguno. La fórmula de Meta4 calcula este concepto con otros, `
        + 'así que el valor cargado puede no ser el que se paga: confirmalo con un legajo. Cada uno está en la lista, con lo cargado y lo liquidado.',
    });
  }
  // Un valor cargado que no se usa en el mes es un aviso por concepto: suele
  // ser un indicador viejo que quedó cargado a muchos legajos.
  for (const [idc, ls] of [...sinUso].sort((a, b) => porNumero(a[0], b[0]))) {
    // Los cargados hace más tiempo primero: el analista decide si un valor fijo viejo es un problema
    // (criterio de Guille del 05/12/2026: amarillo como mínimo, el analista lo define).
    ls.sort((a, b) => String(a.desde).localeCompare(String(b.desde)) || String(a.leg).localeCompare(String(b.leg), 'es', { numeric: true }));
    filas.push({
      legajo: '', quien: `Concepto ${conNombre(p, idc)}`, concepto: conNombre(p, idc), cargado: null, desde: ls[0].desde, liquidado: 'sin importe en ninguna paga del mes',
      alerta: false, aviso: true, sugerencia: null,
      obs: `Valor cargado a ${plural(ls.length, 'legajo', 'legajos')} y el concepto no tiene importe en ninguna de sus pagas del mes (valor que no se usa): `
        + `${ls.slice(0, MAX_LEGAJOS_AVISO).map(x => `${x.leg} (${fmtNum(centavos(x.val))}, cargado desde ${x.desde})`).join(', ')}${ls.length > MAX_LEGAJOS_AVISO ? ' y otros' : ''}.`,
    });
  }
  const iguales = cont.igual || 0, distintos = cont.distinto || 0, noUsados = cont['cargado y no usado'] || 0;
  const notas = [...notasBase];
  notas.push(`${plural(iguales + distintos + noUsados, 'valor cargado comparable', 'valores cargados comparables')} en ${plural(unidades.size, 'legajo', 'legajos')}: `
    + `${iguales} iguales a lo liquidado, ${distintos} distintos${enAvisos ? ` (${enAvisos} en un aviso por concepto, porque Meta4 los calcula con otros conceptos y no coinciden en ningún legajo)` : ''}, ${noUsados} sin uso en el mes.`);
  notas.push(`Tabla val_fase_alta. Comparación por paga (sin retroactivos), nunca contra la suma del mes. Conteo: ${Object.entries(cont).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([k, n]) => `${k} ${n}`).join(', ') || 'ninguna fila'}.`);
  if (noComparables.size) {
    notas.push(`Conceptos con un valor cargado que no se guardan en el acumulado (ni en una columna ni por número de concepto), no comparables: `
      + `${[...noComparables].sort((a, b) => porNumero(a[0], b[0])).map(([c, n]) => `${conNombre(p, c)} (${n})`).join(', ')}.`);
  }
  if (sinValor.size) notas.push(`${plural(sinValor.size, 'legajo', 'legajos')} con un valor cargado vacío o ilegible: ${sinValor.size === 1 ? 'sale' : 'salen'} para revisar, no se ${sinValor.size === 1 ? 'toma' : 'toman'} como cero.`);
  notas.push('[FALTA: qué es en Meta4 una novedad "manual" y cómo se marca una "permanente"; y la parte de fórmula forzada. Hoy se controla el valor cargado en la fase de alta]');
  const fueraDeLegajo = sinUso.size ? [`${plural(sinUso.size, 'concepto', 'conceptos')} con un valor cargado que no se usa en el mes`] : [];
  if (nuncaCoincide.length) fueraDeLegajo.push(`${plural(nuncaCoincide.length, 'concepto', 'conceptos')} con un valor cargado que no coincide con lo liquidado en ningún legajo`);
  return {
    controlId: 'm4p_forzados', period, filas, notas, parametrosCliente: [], fueraDeLegajo,
    fichas: [
      { label: 'Valores comparables', value: iguales + distintos + noUsados, sub: 'por paga, sin retroactivos' },
      { label: 'Iguales', value: iguales },
      { label: 'Sin uso en el mes', value: noUsados, sub: `${plural(sinUso.size, 'concepto', 'conceptos')}; aviso: no cuenta como legajo para revisar` },
    ],
    legajosAlerta: legajosDeFilas(filas),
    conteos: { evaluados: unidades.size, alertas: new Set(filas.filter(x => x.alerta).map(x => x.legajo)).size,
      iguales, distintos, sinUso: noUsados, conceptosSinUso: sinUso.size, conceptosNuncaCoinciden: nuncaCoincide.length, sinValor: sinValor.size, detalle: cont },
  };
}

// ── 22 Contabilidad desglosada ──────────────────────────────────────────────

/**
 * 22: sobre la contabilidad desglosada de la base (`contab_desg`), con pago en
 * el mes: (1) debe = haber por fecha de pago, con 1 peso de tolerancia; (2) la
 * línea del neto (haber − debe del concepto del neto) contra el neto liquidado,
 * por legajo y fecha de pago, al centavo. El neto es el 9000 o el concepto del
 * parámetro neto_por_concepto de la empresa del legajo. Una paga con neto
 * liquidado que no está en la desglosada es un aviso. Un legajo contabilizado sin
 * ninguna paga en el paquete sale para revisar; sólo se deja afuera cuando se
 * comprueba que es de otra empresa. Una línea sin legajo (vacío o cero: un
 * total, una provisión) no es un empleado: se cuenta aparte, y no entra en el
 * balance de la paga ni como contabilizado sin cobrar.
 */
export function calcularDesglosada(p, period, notasBase = []) {
  const parametrosCliente = [];
  const conCorte = p.empresasSel.length > 0;
  const enElAcumulado = new Set();
  for (const t of p.todasLasEntradas()) enElAcumulado.add(t.leg);

  // Las empresas para las que se pidió la extracción, si vino cortada. Sin corte, toda la base es de esta corrida.
  const extraidas = String(p.empresaExtraccion || '').split(',').map(x => x.trim()).filter(Boolean);
  const esDeOtraEmpresa = (leg, dia) => {
    if (conCorte) return !p.empresasSel.includes(p.empresaEl(leg, dia));
    if (enElAcumulado.has(leg) || !extraidas.length) return false;
    const emp = p.empresaEnBase(leg, dia) ?? p.empresaEl(leg, dia);
    return !!emp && !extraidas.includes(emp);
  };

  let delMes = 0, otraEmpresa = 0, ilegibles = 0;
  const lineas = [];
  const sinLegajo = [];                // { pago, debe, haber } de las líneas que no son de un empleado
  for (const r of p.tablas.contab_desg || []) {
    const pago = fechaPaquete(r.FEC_PAGO);
    if (!pago || pago.slice(0, 7) !== period) continue;
    delMes++;
    const leg = p.keyFn(r.ID_EMPLEADO);
    const esSinLegajo = /^0*(\.0+)?$/.test(String(r.ID_EMPLEADO ?? '').trim()) && !enElAcumulado.has(leg);
    // Base con varias empresas: sólo las líneas de los legajos de esta corrida.
    if (!esSinLegajo && esDeOtraEmpresa(leg, pago)) { otraEmpresa++; continue; }
    // Una línea de debe trae el haber vacío o en cero (y al revés): vacío es
    // cero. Lo que no se puede leer no es cero: se cuenta y se dice.
    const lee = (v) => (String(v ?? '').trim() === '' ? 0 : numPaquete(v));
    const debe = lee(r.DEBE), haber = lee(r.HABER);
    if (esSinLegajo) { sinLegajo.push({ pago, debe, haber }); continue; }
    if (debe === null || haber === null) { ilegibles++; continue; }
    lineas.push({ leg, pago, concepto: idNum(r.ID_CONCEPTO), debe, haber });
  }
  const notas = [...notasBase];
  const notaSinLegajo = () => {
    if (!sinLegajo.length) return;
    const uno = sinLegajo.length === 1, rotas = sinLegajo.some(x => x.debe === null || x.haber === null);
    notas.push(`${plural(sinLegajo.length, 'línea', 'líneas')} de la desglosada sin legajo (vacío o cero)${rotas ? '' : `: debe ${fmtNum(centavos(sinLegajo.reduce((t, x) => t + x.debe, 0)))}, haber ${fmtNum(centavos(sinLegajo.reduce((t, x) => t + x.haber, 0)))}`}. `
      + `No ${uno ? 'es' : 'son'} de un empleado: no ${uno ? 'cuenta' : 'cuentan'} como contabilizado sin paga ni ${uno ? 'entra' : 'entran'} en el balance debe = haber.`);
  };
  if (!lineas.length && !ilegibles) {
    notaSinLegajo();
    return {
      controlId: 'm4p_desglosada', period, filas: [], notas, parametrosCliente,
      sinDato: 'la contabilidad desglosada no tiene líneas con pago en el mes: el cliente no tiene contabilidad de nómina en Meta4, o todavía no se generó.'
        + (otraEmpresa ? ` (${plural(otraEmpresa, 'línea es', 'líneas son')} de legajos de otra empresa de la base.)` : '')
        + (sinLegajo.length ? ` (${plural(sinLegajo.length, 'línea no tiene', 'líneas no tienen')} legajo.)` : ''),
      conteos: { evaluados: 0, alertas: 0 },
    };
  }

  const filas = [];
  // 1. Debe = haber por fecha de pago.
  const porPago = new Map();
  for (const l of lineas) {
    if (!porPago.has(l.pago)) porPago.set(l.pago, { debe: 0, haber: 0 });
    const x = porPago.get(l.pago);
    x.debe += l.debe; x.haber += l.haber;
  }
  const pagos = [...porPago.keys()].sort();
  let sinBalancear = 0;
  for (const fp of pagos) {
    const { debe, haber } = porPago.get(fp);
    if (Math.abs(exacto(debe - haber)) > TOL_BALANCE) {
      sinBalancear++;
      // Las líneas sin legajo no entran en la cuenta, pero si son justo la contrapartida el analista lo tiene que saber.
      const aparte = sinLegajo.filter(x => x.pago === fp);
      const conAparte = aparte.length && aparte.every(x => x.debe !== null && x.haber !== null)
        && Math.abs(exacto(debe - haber + aparte.reduce((t, x) => t + x.debe - x.haber, 0))) <= TOL_BALANCE;
      filas.push({ legajo: '', quien: `Paga del ${fp}`, pago: fp, netoDesglosada: null, netoLiquidado: null, diferencia: centavos(debe - haber),
        alerta: true, sugerencia: null, obs: `La desglosada de la paga no balancea: debe ${fmtNum(centavos(debe))}, haber ${fmtNum(centavos(haber))}.${conAparte ? ` Con ${aparte.length === 1 ? 'la línea' : `las ${aparte.length} líneas`} sin legajo de esa paga sí balancea.` : ''}` });
    }
  }

  // 2. Neto por legajo y fecha de pago. El concepto del neto es el de la empresa de cada legajo.
  const netoDe = new Map();          // legajo → { concepto, col, especifico }
  const usados = new Map();
  const neto = (leg) => {
    if (!netoDe.has(leg)) {
      const param = p.usarParam('neto_por_concepto', parametrosCliente, leg, period);
      const concepto = param !== null && param !== undefined ? String(param) : CONCEPTO_NETO;
      const esp = concepto !== CONCEPTO_NETO || (param !== null && param !== undefined);
      const col = esp ? p.colConcepto(concepto) : p.col('neto');
      netoDe.set(leg, { concepto, col, especifico: esp });
      usados.set(concepto, esp ? `concepto ${concepto} (específico del cliente)` : `concepto ${CONCEPTO_NETO}`);
    }
    return netoDe.get(leg);
  };
  const netoConta = new Map();       // 'legajo|pago' → haber − debe de la línea del neto
  for (const l of lineas) {
    if (l.concepto !== neto(l.leg).concepto) continue;
    const k = `${l.leg}|${l.pago}`;
    netoConta.set(k, (netoConta.get(k) || 0) + l.haber - l.debe);
  }
  const netoBase = new Map();        // 'legajo|pago' → neto liquidado (todas las imputaciones de ese pago)
  for (const leg of p.liquidados(period)) {
    const { col } = neto(leg);
    if (!col) continue;
    for (const t of p.entradas(leg, period)) {
      if (!t.cols.has(col)) continue;
      const k = `${leg}|${t.pago}`;
      netoBase.set(k, (netoBase.get(k) || 0) + t.cols.get(col));
    }
  }
  const hayNeto = netoConta.size > 0;
  const fueraDeLegajo = [];
  if (sinBalancear) fueraDeLegajo.push(`${plural(sinBalancear, 'paga', 'pagas')} de la desglosada que no ${sinBalancear === 1 ? 'balancea' : 'balancean'} (debe distinto de haber)`);
  const evaluados = new Set();
  // Contabilizado y sin una sola paga en lo que trae el paquete: no hay neto contra qué cruzarlo, y ése es el hallazgo.
  const sinPaga = new Set();
  for (const l of lineas) {
    if (enElAcumulado.has(l.leg)) continue;
    const k = `${l.leg}|${l.pago}`;
    if (sinPaga.has(k)) continue;
    sinPaga.add(k);
    evaluados.add(l.leg);
    filas.push({ legajo: l.leg, pago: l.pago, netoDesglosada: netoConta.has(k) ? centavos(netoConta.get(k)) : null, netoLiquidado: null, diferencia: null,
      alerta: true, sugerencia: null, especifico: neto(l.leg).especifico,
      obs: 'Contabilizado en la desglosada y sin ninguna paga en el paquete: puede ser una paga que se anuló después de contabilizar.' });
    netoConta.delete(k);
  }
  let sinConta = [];
  if (hayNeto) {
    const claves = new Set([...[...netoBase].filter(([, v]) => exacto(v) !== 0).map(([k]) => k), ...netoConta.keys()]);
    const partes = (k) => { const i = k.lastIndexOf('|'); return [k.slice(0, i), k.slice(i + 1)]; };
    sinConta = [...new Set([...claves].map(k => partes(k)[1]).filter(fp => !porPago.has(fp)))].sort();
    for (const fp of sinConta) {
      const ks = [...claves].filter(k => partes(k)[1] === fp);
      const total = centavos(ks.reduce((s, k) => s + (netoBase.get(k) || 0), 0));
      filas.push({ legajo: '', quien: `Paga del ${fp}`, pago: fp, netoDesglosada: null, netoLiquidado: total, diferencia: null,
        alerta: false, aviso: true, sugerencia: null,
        obs: `La paga (${plural(new Set(ks.map(k => partes(k)[0])).size, 'legajo', 'legajos')}) no está en la contabilidad desglosada: no se contabilizó o se contabiliza por otro lado.` });
    }
    if (sinConta.length) fueraDeLegajo.push(`${plural(sinConta.length, 'paga', 'pagas')} del mes que no ${sinConta.length === 1 ? 'está' : 'están'} en la desglosada`);
    const orden = [...claves].filter(k => porPago.has(partes(k)[1]))
      .sort((a, b) => String(partes(a)[0]).localeCompare(String(partes(b)[0]), 'es', { numeric: true }) || partes(a)[1].localeCompare(partes(b)[1]));
    for (const k of orden) {
      const [leg, fp] = partes(k);
      evaluados.add(leg);
      // La diferencia se compara con los dos lados sin redondear (como el script); lo que se muestra va a centavos.
      const difExacta = netoConta.has(k) ? exacto(netoConta.get(k) - (netoBase.get(k) || 0)) : null;
      const nb = centavos(netoBase.get(k) || 0);
      const nc = netoConta.has(k) ? centavos(netoConta.get(k)) : null;
      const especifico = neto(leg).especifico;
      const fila = { legajo: leg, pago: fp, netoDesglosada: nc, netoLiquidado: nb, diferencia: difExacta === null ? null : centavos(difExacta),
        alerta: false, sugerencia: null, especifico, obs: '' };
      if (nc === null) {
        fila.alerta = true;
        fila.obs = 'Neto liquidado en la paga sin línea de neto en la desglosada.';
      } else if (Math.abs(difExacta) > TOL_IGUAL) {
        fila.alerta = true;
        fila.obs = 'El neto de la desglosada no coincide con el neto liquidado en la paga.';
      }
      filas.push(fila);
    }
  } else {
    const conceptos = [...new Set([...netoDe.values()].map(x => x.concepto))].sort(porNumero).join(', ') || CONCEPTO_NETO;
    notas.push(`[FALTA: la desglosada no tiene líneas del concepto ${conceptos} (neto); sin eso no se cruza el neto por legajo]`);
    fueraDeLegajo.push(`la desglosada no tiene líneas del neto: sólo se controló debe = haber de ${plural(pagos.length, 'paga', 'pagas')}`);
  }

  const nSinPaga = new Set([...sinPaga].map(k => k.slice(0, k.lastIndexOf('|')))).size;
  const conDiferencia = new Set(filas.filter(f => f.alerta && f.legajo !== '').map(f => f.legajo)).size;
  notas.unshift(`Desglosada: ${plural(pagos.length, 'fecha de pago', 'fechas de pago')} (${pagos.join(', ')}), ${sinBalancear} sin balancear; `
    + `neto de ${plural(evaluados.size, 'legajo', 'legajos')} cruzado contra lo liquidado, ${conDiferencia} para revisar`
    + `${nSinPaga ? `, ${plural(nSinPaga, 'contabilizado', 'contabilizados')} sin ninguna paga` : ''}`
    + `${sinConta.length ? `; ${plural(sinConta.length, 'paga', 'pagas')} del mes que no ${sinConta.length === 1 ? 'está' : 'están'} en la desglosada` : ''}.`);
  notas.push(`${plural(lineas.length, 'línea', 'líneas')} de la desglosada con pago en el mes. Neto: ${[...usados.values()].sort().join('; ') || `concepto ${CONCEPTO_NETO}`}, haber − debe de su línea contra el neto liquidado en esa fecha de pago. `
    + `Tolerancias: 1 peso para debe = haber de la paga, 1 centavo para el neto.`);
  if (otraEmpresa) notas.push(`${plural(otraEmpresa, 'línea', 'líneas')} de legajos de otra empresa de la base quedaron afuera; el balance debe = haber se mira sólo sobre las de esta corrida.`);
  notaSinLegajo();
  if (ilegibles) {
    notas.push(`${plural(ilegibles, 'línea', 'líneas')} de la desglosada con el debe o el haber ilegible quedaron afuera (no se toman como cero): el balance puede no cerrar por eso.`);
    fueraDeLegajo.push(`${plural(ilegibles, 'línea', 'líneas')} de la desglosada con importe ilegible`);
  }
  notas.push(FALTA_ASIENTO);
  return {
    controlId: 'm4p_desglosada', period, filas, notas, parametrosCliente, fueraDeLegajo,
    // Una paga que no balancea pinta rojo aunque ningún legajo tenga diferencia (criterio de Guille del 05/12/2026).
    pisoRojo: sinBalancear > 0,
    fichas: [
      { label: 'Fechas de pago', value: pagos.length, sub: `${sinBalancear} sin balancear`, tone: sinBalancear ? 'warn' : undefined },
      { label: 'Pagas sin desglosada', value: sinConta.length, sub: 'aviso: no cuenta como legajo para revisar' },
      { label: 'Asiento del cliente', value: 'no se lee', sub: 'falta el lector: se controla sólo la desglosada' },
    ],
    legajosAlerta: legajosDeFilas(filas, f => f.alerta && f.legajo !== ''),
    conteos: { evaluados: evaluados.size, alertas: conDiferencia, pagos: pagos.length, sinBalancear, pagasSinDesglosada: sinConta.length, lineas: lineas.length, sinLegajo: sinLegajo.length },
  };
}

// ── Columnas de la planilla y del CSV ────────────────────────────────────────

const escHtml = (str) => String(str ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const texto = (key, label, band, extra = {}) => ({ key, label, band, cell: f => escHtml(f[key] || '—'), csv: f => f[key] || '', ...extra });
const importe = (key, label, band, extra = {}) => ({ key, label, band, num: true, cell: f => escHtml(fmtNum(f[key])), csv: f => (f[key] === null || f[key] === undefined ? '' : fmtNum(f[key])), ...extra });

/**
 * Por control, las columnas de la planilla. Recibe las tres comunes a todos los
 * controles del paquete (legajo, observación y sugerencia), que arma
 * `columnasDe` de meta4Paquete.js.
 */
export const COLUMNAS_ENTREGABLES = {
  m4p_novedades: ({ legajo, obs, sug }) => [legajo,
    texto('novedad', 'Novedad', 'Cargado'),
    importe('valor', 'Valor cargado', 'Cargado'),
    texto('vigencia', 'Vigencia', 'Cargado', { close: true }),
    texto('buscados', 'Conceptos donde se busca', 'Liquidado', { sub: 'los que la usan en su fórmula' }),
    texto('liquidado', 'Con importe en el mes', 'Liquidado', { sub: 'todas las pagas', close: true }),
    obs, sug],
  m4p_forzados: ({ legajo, obs, sug }) => [legajo,
    texto('concepto', 'Concepto', 'Cargado'),
    importe('cargado', 'Valor cargado', 'Cargado'),
    texto('desde', 'Desde', 'Cargado', { close: true }),
    texto('liquidado', 'Liquidado por paga', 'Liquidado', { sub: 'sin retroactivos', close: true }),
    obs, sug],
  m4p_desglosada: ({ legajo, obs, sug }) => [legajo,
    texto('pago', 'Fecha de pago', 'Paga', { close: true }),
    importe('netoDesglosada', 'Neto en la desglosada', 'Neto', { sub: 'haber − debe' }),
    importe('netoLiquidado', 'Neto liquidado', 'Neto'),
    importe('diferencia', 'Diferencia', 'Neto', { close: true }),
    obs, sug],
};
