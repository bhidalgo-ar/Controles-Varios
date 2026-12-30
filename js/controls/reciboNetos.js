// reciboNetos.js — La liquidación de los dos meses de un legajo, para la Variación de netos (D-220), y su resumen (D-230).
//
// Guarda, por concepto, lo que se le liquidó en cada mes, y lo parte igual que el control: lo que compara son los Fijos o
// habituales; lo que deja afuera, los Variables, los Retroactivos y los Anticipos. No calcula nada nuevo: cada parte tiene
// que dar el importe que el control ya informó. Lo que ningún concepto explica sale como «Sin identificar», nunca escondido.
// El resumen nombra sólo los conceptos que cambiaron, con su más o su menos (D-231).
//
// En la corrida queda `fila.recibo` (renglones cortos) y `results.conceptosRecibo` (columna → número y nombre); una
// corrida guardada antes no los trae y se ve como se veía.

import { formatAmount } from '../utils/currency.js';
import { periodToLabel } from '../utils/dates.js';

/** Los descuentos que siguen solos al sueldo. En Axton la columna del total no es la del concepto: se reconocen por el nombre. */
const APORTE_RE = /^jubil|ley 19\.?032|^inssj|^obra social|^anssal|sindic|^faecys/;
const NO_APORTE_RE = /adicional|adherente|voluntari|familiar|prest|credito|ayuda|turismo|hotel|farmacia|mutual|seguro|compra|orden|embargo|multa|gasto|superador|privad/;
const GANANCIAS_RE = /ganancias|ingresos personales/, NO_GANANCIAS_RE = /embargo|prest/;

/** 'ap' un aporte o la cuota sindical, 'ig' Ganancias, '' cualquier otro descuento. `nombres` ya sin tildes y en minúscula. */
export const familiaDeDescuento = (nombres) => (nombres.some(n => GANANCIAS_RE.test(n) && !NO_GANANCIAS_RE.test(n)) ? 'ig'
  : nombres.some(n => APORTE_RE.test(n) && !NO_APORTE_RE.test(n)) ? 'ap' : '');

const centavos = (v) => Math.round(v * 100) / 100;
const SIN_IMPORTE = 0.005;

/** Los renglones que no son un concepto de la liquidación. */
const RENGLONES = {
  otra: 'Neto cobrado en otra empresa',
  devAp: 'Aportes de los Variables',
  devIg: 'Ganancias de los Variables',
  ant: 'Anticipo sin pago previo',
  resto: 'Sin identificar',
};

/**
 * Los renglones de un legajo. Cada mes viene como lo separó el control.
 *
 * @param {object} o
 * @param {Record<'ant'|'act', { nor: Map<string, number>, retro: Map<string, number>, neto: number, hab: number,
 *   neutraliza: number, dev: {aportes:number, ganancias:number}, otra?: number, otraRetro?: number }>} o.meses
 * @param {Set<string>} o.haberes  columnas que suman al neto
 * @param {Set<string>} o.descuentos  columnas que restan
 * @param {Set<string>} o.noHabituales
 * @param {Set<string>} o.anticipos
 * @returns {[string, string, number, number][]}  `[grupo, columna o renglón, mes anterior, este mes]`, con el signo que
 *   tienen en el neto. Grupos: `c` lo que se compara, `n` no habitual, `a` anticipo, `r` retroactivo.
 */
export function armarRecibo({ meses, haberes, descuentos, noHabituales, anticipos }) {
  const LADOS = ['ant', 'act'];
  const renglones = new Map();
  const sumar = (grupo, que, lado, v) => {
    if (!v) return;
    const k = `${grupo}|${que}`;
    if (!renglones.has(k)) renglones.set(k, { ant: 0, act: 0 });
    renglones.get(k)[lado] += v;
  };
  for (const lado of LADOS) {
    const m = meses[lado];
    const total = { c: 0, a: 0, r: 0 };
    const efecto = (col, v) => (haberes.has(col) ? v : 0) - (descuentos.has(col) ? v : 0);
    for (const [col, v] of m.nor) {
      const e = efecto(col, v);
      const grupo = anticipos.has(col) ? 'a' : noHabituales.has(col) ? 'n' : 'c';
      sumar(grupo, col, lado, e);
      if (grupo !== 'n') total[grupo] += e;
    }
    for (const [col, v] of m.retro) { const e = efecto(col, v); sumar('r', col, lado, e); total.r += e; }

    // Lo que el control le devolvió al neto que compara es descuento de lo que no compara: sale de un lado y va al otro.
    for (const [que, v] of [['devAp', m.dev.aportes], ['devIg', m.dev.ganancias]]) {
      sumar('c', que, lado, v);
      sumar('n', que, lado, -v);
      total.c += v;
    }
    const otra = m.otra || 0, otraRetro = m.otraRetro || 0;
    sumar('c', 'otra', lado, otra - otraRetro);
    sumar('r', 'otra', lado, otraRetro);
    total.c += otra - otraRetro;
    total.r += otraRetro;

    // Del anticipo descontado se saca sólo lo que cubre uno pagado: lo demás es un descuento y se compara.
    const sinCubrir = total.a - m.neutraliza;
    if (Math.abs(sinCubrir) > SIN_IMPORTE) { sumar('c', 'ant', lado, sinCubrir); sumar('a', 'ant', lado, -sinCubrir); total.c += sinCubrir; }

    const falta = m.hab - total.c;
    if (Math.abs(falta) > SIN_IMPORTE) sumar('c', 'resto', lado, falta);
    const faltaRetro = m.retroNeto - total.r;
    if (Math.abs(faltaRetro) > SIN_IMPORTE) sumar('r', 'resto', lado, faltaRetro);
  }
  return [...renglones].map(([k, v]) => [...k.split('|'), centavos(v.ant), centavos(v.act)])
    .filter(([, , a, b]) => a || b);
}

/** Hasta cuánto es el redondeo de las pagas del mes. */
const REDONDEO = 5;
/** Cuántos conceptos se nombran de cada parte en el resumen. */
const MAX_EN_EL_RESUMEN = 3;
/** Los aportes siguen al sueldo: con todos los que hay, no llegan a esta parte de lo que se movieron los haberes. */
const APORTES_SOBRE_HABERES = 0.25;
/** Un renglón del resumen que no llega a esta parte del que más pesa no se muestra. */
const POCO = 0.01;

const suma = (ls, k) => centavos(ls.reduce((s, l) => s + l[k], 0));
/** Cuánto varió en porcentaje, sobre el mes anterior. `null` si no se puede decir: no había nada, o cambió de signo. */
const variacion = (ant, act) => (ant && !(ant < 0 && act > 0) && !(ant > 0 && act < 0) ? Math.round((act / ant - 1) * 10000) / 100 : null);
const conTotales = (x, ls) => { const ant = suma(ls, 'ant'), act = suma(ls, 'act'); return { ...x, ant, act, dif: centavos(act - ant), pct: variacion(ant, act) }; };

/** Las partes del neto, con los nombres de todos los días. `bloques`: los renglones de cada una, con su subtotal. */
const PARTES = [
  { id: 'fijos', titulo: 'Fijos o habituales', bloques: [['Haberes', l => l.haber === true], ['Descuentos', l => l.haber === false], ['Otros', l => l.haber === null]], grupo: 'c' },
  { id: 'variables', titulo: 'Variables', grupo: 'n' },
  { id: 'retro', titulo: 'Retroactivos', grupo: 'r' },
  { id: 'anticipos', titulo: 'Anticipos', grupo: 'a' },
];

/**
 * El recibo de una fila, listo para dibujar. `null` si la corrida no lo guardó.
 *
 * Fijos o habituales es lo que el control compara: lo que cobra todos los meses. Variables, lo que no cobra todos los meses.
 *
 * @returns {null | { partes: object[], neto: {ant:number, act:number, dif:number, pct:number|null}, ganancias: number, aportes: number, haberes: number, meses: {ant:string, act:string}, corte: string }}
 *   cada parte: `{ id, titulo, ant, act, dif, pct, bloques, efectos }`, y cada bloque `{ titulo, ant, act, dif, pct, lineas:[{ codigo, nombre, ant, act, dif, pct, movio }] }`.
 *   `efectos`: los conceptos que cambiaron, de mayor a menor, sin los aportes ni Ganancias. Los aportes van en un solo renglón.
 *   `ganancias`, `aportes` y `haberes`: cuánto cambió cada uno en todo el recibo.
 */
export function leerRecibo(fila, results) {
  if (!fila?.recibo?.length || !results?.conceptosRecibo) return null;
  const cat = results.conceptosRecibo;
  const lineas = fila.recibo.map(([grupo, que, ant, act]) => {
    const c = cat[que];
    // Los conceptos vienen con decimales y el neto se redondea, una vez por paga: unos pesos no son algo sin explicar.
    const redondeo = que === 'resto' && Math.max(Math.abs(ant), Math.abs(act)) <= REDONDEO;
    return { grupo, que, codigo: c?.[0] || '', nombre: redondeo ? 'Redondeo' : RENGLONES[que] || c?.[1] || `Columna ${que}`,
      esAporte: c?.[2] === 'ap' || que === 'devAp', esIg: c?.[2] === 'ig' || que === 'devIg', esDev: que === 'devAp' || que === 'devIg',
      haber: c ? c[3] === 1 : que === 'devAp' || que === 'devIg' ? false : null, ant, act, dif: centavos(act - ant), pct: variacion(ant, act) };
  });
  const orden = (a, b) => (a.codigo ? 0 : 1) - (b.codigo ? 0 : 1) || (Number(a.codigo) || 0) - (Number(b.codigo) || 0) || a.nombre.localeCompare(b.nombre);
  // Los aportes se leen juntos, cada parte con los suyos. Ganancias queda como en el recibo: lo que es de los Variables sale en otro renglón.
  const paraVer = (ls, grupo) => {
    const ap = ls.filter(l => l.esAporte), ig = ls.filter(l => l.esIg && l.esDev);
    return [...ls.filter(l => !ap.includes(l) && !ig.includes(l)).sort(orden),
      ...(ap.length ? [conTotales({ codigo: '', nombre: 'Aportes', movio: false }, ap)] : []),
      ...ig.map(l => ({ ...l, nombre: grupo === 'c' ? l.nombre : 'Ganancias' }))].filter(l => l.ant || l.act);
  };
  const efectosDe = (ls) => {
    const por = new Map();
    for (const l of ls) {
      if (l.esAporte || l.esIg) continue;
      const x = por.get(l.nombre) || { que: l.que, nombre: l.nombre, codigo: l.codigo, dif: 0 };
      x.dif = centavos(x.dif + l.dif);
      por.set(l.nombre, x);
    }
    return [...por.values()].filter(x => Math.abs(x.dif) > REDONDEO).sort((a, b) => Math.abs(b.dif) - Math.abs(a.dif));
  };

  const partes = PARTES.map(({ id, titulo, grupo, bloques = [['', () => true]] }) => {
    const suyas = lineas.filter(l => l.grupo === grupo), efectos = efectosDe(suyas);
    // El renglón que más movió a su parte va marcado, para encontrarlo sin leer toda la cuenta.
    const mayor = efectos[0];
    for (const l of suyas) l.movio = !!mayor && l.codigo === mayor.codigo && l.que === mayor.que;
    return conTotales({ id, titulo, efectos, bloques: bloques.map(([t, f]) => ({ t, ls: suyas.filter(f) })).filter(b => b.ls.length)
      .map(({ t, ls }) => conTotales({ titulo: t, lineas: paraVer(ls, grupo) }, ls)) }, suyas);
  }).filter(p => p.bloques.length);
  const neto = { ant: fila.netoAnt, act: fila.netoAct, dif: centavos(fila.netoAct - fila.netoAnt), pct: variacion(fila.netoAnt, fila.netoAct) };
  const cambio = (f) => suma(lineas.filter(f), 'dif');
  return { partes, neto, ganancias: cambio(l => l.esIg), aportes: cambio(l => l.esAporte), haberes: cambio(l => l.haber && l.grupo !== 'a'), meses: { ant: results.mesAnterior, act: results.period }, corte: /^[\d.,]+$/.test(results.umbralPct || '') ? `${results.umbralPct} %` : '' };
}

export const conPorcentaje = (v) => `${v > 0 ? '+' : ''}${v.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} %`;
const conSigno = (v) => `${v > 0 ? '+' : ''}${formatAmount(v)}`;
const pesos = (v) => formatAmount(Math.abs(v));
const mesLlano = (period) => (period ? periodToLabel(period).split(' ')[0].toLowerCase() : 'el mes anterior');

/** Los que alcanzan para explicar la parte: casi todo lo que se movió, y no más de tres. */
function losQueExplican(efectos) {
  // Dos conceptos que se anulan entre sí al centavo (las vacaciones y su descuento) no explican nada.
  const xs = [...efectos];
  for (let i = 0; i < xs.length; i++) {
    const j = xs.findIndex((x, n) => n > i && centavos(x.dif + xs[i].dif) === 0);
    if (j > 0) { xs.splice(j, 1); xs.splice(i--, 1); }
  }
  const total = xs.reduce((s, x) => s + Math.abs(x.dif), 0), out = [];
  let van = 0;
  for (const x of xs) {
    if (out.length === MAX_EN_EL_RESUMEN || van >= total * 0.95 || (out.length && Math.abs(x.dif) < total * 0.05)) break;
    out.push({ nombre: x.nombre, dif: x.dif });
    van += Math.abs(x.dif);
  }
  return out;
}

/**
 * Por qué el control lo marcó, o por qué no. `aparte`: no es lo de siempre (los Fijos o habituales pasaron el corte) y hay que
 * decirlo junto al resumen.
 */
function motivo(fila, { partes, corte }, antes) {
  const limite = corte ? `el corte de ${corte}` : 'el corte';
  const falta = fila.anticipoSinPagar ? `Anticipo sin pago previo: ${formatAmount(fila.anticipoSinPagar)}.` : '';
  // Si el anticipo ya está entre los conceptos, no se dice dos veces.
  const anticipo = partes.some(p => losQueExplican(p.efectos).some(x => x.nombre === RENGLONES.ant)) ? '' : falta;
  const con = (texto, aparte) => ({ motivo: [anticipo, texto].filter(Boolean).join(' '), aparte: !!anticipo || (aparte && !!texto) });
  if (!fila.netoAnt) return con('', false);
  if (fila.marcaPorHaberes) return con(`Haberes habituales ${conPorcentaje(fila.varHhPct)}: superan ${limite}.`, true);
  if ((fila.varHabPct ?? null) === null) return con(fila.alerta ? `Sin Fijos o habituales en ${antes}: se compara el neto total.` : '', true);
  const pasa = fila.alerta && !/^La variación queda dentro del umbral/.test(fila.obs || '');
  if (pasa) return con(`Los Fijos o habituales superan ${limite}.`, false);
  if (fila.alerta && falta) return { motivo: anticipo || 'Se marca por el anticipo sin pago previo.', aparte: !!anticipo };
  return con(`Los Fijos o habituales no superan ${limite}.`, false);
}

/**
 * Qué pasó con el neto, para decidir sin abrir la cuenta: cuánto más o menos cobró y qué conceptos cambiaron, de lo que más
 * pesa a lo que menos. Más es que este mes suma más que el anterior; un descuento que creció va en menos, como en la cuenta.
 *
 * Los aportes no se nombran porque siguen al sueldo; sí cuando cambiaron por su cuenta, que es lo que habría que mirar.
 *
 * @returns {{ titulo: string, contra: string, pct: number|null, causas: { id:string, nombre:string, conceptos:{nombre:string, dif:number}[] }[], motivo: string, aparte: boolean }}
 */
export function resumenDeRecibo(fila, recibo) {
  const { neto, partes, meses, ganancias, aportes, haberes } = recibo, antes = mesLlano(meses.ant);
  const titulo = !fila.netoAnt ? `Sin neto en ${antes}` : neto.dif ? `Cobró ${pesos(neto.dif)} ${neto.dif > 0 ? 'más' : 'menos'}` : 'Cobró lo mismo';
  const sueltos = [Math.abs(ganancias) > REDONDEO && { id: 'ganancias', nombre: 'Ganancias', conceptos: [{ nombre: '', dif: ganancias }] },
    Math.abs(aportes) > Math.abs(haberes) * APORTES_SOBRE_HABERES + REDONDEO && { id: 'aportes', nombre: 'Aportes', conceptos: [{ nombre: '', dif: aportes }] }];
  const peso = (c) => Math.abs(suma(c.conceptos, 'dif'));
  const todas = [...partes.map(p => ({ id: p.id, nombre: p.titulo, conceptos: losQueExplican(p.efectos) })), ...sueltos].filter(c => c && c.conceptos.length);
  // Unos pesos de un bono, al lado de un cambio de millones, no ayudan a decidir: quedan en la cuenta.
  const piso = Math.max(0, ...todas.map(peso)) * POCO;
  const causas = todas.filter(c => peso(c) >= piso).sort((a, b) => peso(b) - peso(a));
  return { titulo, contra: fila.netoAnt ? `que en ${antes}` : '', pct: neto.pct, causas, ...motivo(fila, recibo, antes) };
}

/** El título con el mes contra el que se compara: para donde no hay una columna que lo diga. */
export const tituloConMes = ({ titulo, contra, pct }) => `${titulo}${contra ? ` ${contra}` : ''}${pct ? ` (${conPorcentaje(pct)})` : ''}`;

/** El mismo resumen, en un párrafo: para el modo revisión, los motivos y el Detalle. */
export function fraseDeRecibo(fila, recibo) {
  const resumen = resumenDeRecibo(fila, recibo);
  return [`${tituloConMes(resumen)}.`, ...resumen.causas.map(c => `${c.nombre}: ${c.conceptos.map(x => `${x.nombre} ${conSigno(x.dif)}`.trim()).join('; ')}.`), resumen.motivo].filter(Boolean).join(' ');
}
