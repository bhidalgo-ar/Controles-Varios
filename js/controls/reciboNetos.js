// reciboNetos.js — La liquidación de los dos meses de un legajo, para la Variación de netos (D-220), y su resumen (D-230).
//
// Guarda, por concepto, lo que se le liquidó en cada mes, y lo parte igual que el control: lo que compara son los Fijos o
// habituales; lo que deja afuera, los Variables, los Retroactivos y los Anticipos. No calcula nada nuevo: cada parte tiene
// que dar el importe que el control ya informó. Lo que ningún concepto explica sale como «Sin identificar», nunca escondido.
// El resumen explica la diferencia entera del neto, también la que el control no mira para marcar.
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
  ant: 'Anticipo descontado que no tiene uno pagado',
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

/** Aportes y cuota sindical se leen juntos: suben y bajan con el sueldo, y sueltos tapan al que los movió. */
const APORTES = 'aportes', GANANCIAS = 'Ganancias', LEY = `${APORTES} y ${GANANCIAS}`;
/** Hasta cuánto es el redondeo de las pagas del mes. */
const REDONDEO = 5;
/** Cuántos conceptos se nombran de cada parte en el resumen. */
const MAX_EN_EL_RESUMEN = 3;

const May = (t) => t.charAt(0).toUpperCase() + t.slice(1);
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
 * @returns {null | { partes: object[], neto: {ant:number, act:number, dif:number, pct:number|null}, meses: {ant:string, act:string}, corte: string }}
 *   cada parte: `{ id, titulo, ant, act, dif, pct, bloques, efectos }`, y cada bloque `{ titulo, ant, act, dif, pct, lineas:[{ codigo, nombre, ant, act, dif, pct, movio }] }`.
 *   `efectos`: lo que movió a la parte, por concepto y de mayor a menor, con los aportes juntos.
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
  // Los aportes y Ganancias de lo variable están descontados con los demás: salen de los fijos en un renglón y entran en otro.
  const paraVer = (ls) => {
    const dev = ls.filter(l => l.esDev), otras = ls.filter(l => !l.esDev).sort(orden);
    if (!dev.length) return otras;
    const que = [dev.some(l => l.esAporte) && 'aportes', dev.some(l => l.esIg) && 'Ganancias'].filter(Boolean).join(' y ');
    return [...otras, conTotales({ codigo: '', nombre: `${May(que)} de ${dev[0].grupo === 'c' ? 'los Variables' : 'estos conceptos'}`, movio: false }, dev)];
  };
  // Por concepto, con los aportes juntos y Ganancias sin la parte que es de los Variables.
  const efectosDe = (ls) => {
    const por = new Map();
    for (const l of ls) {
      const k = l.esAporte ? APORTES : l.esIg ? GANANCIAS : l.nombre;
      const x = por.get(k) || { que: l.que, nombre: k, codigo: l.codigo, dif: 0, ant: 0, act: 0, descuento: l.haber === false, recibo: { ant: 0, act: 0 } };
      for (const c of ['ant', 'act', 'dif']) x[c] = centavos(x[c] + l[c]);
      // Lo que dice el recibo, sin lo que se pasa de una parte a la otra.
      if (!l.esDev) for (const c of ['ant', 'act']) x.recibo[c] = centavos(x.recibo[c] + l[c]);
      por.set(k, x);
    }
    return [...por.values()].filter(x => Math.abs(x.dif) > REDONDEO).sort((a, b) => Math.abs(b.dif) - Math.abs(a.dif));
  };

  const partes = PARTES.map(({ id, titulo, grupo, bloques = [['', () => true]] }) => {
    const suyas = lineas.filter(l => l.grupo === grupo), efectos = efectosDe(suyas);
    // El renglón que más movió a su parte va marcado, para encontrarlo sin leer toda la cuenta.
    const mayor = efectos.find(x => x.nombre !== APORTES);
    for (const l of suyas) l.movio = !!mayor && !l.esDev && l.codigo === mayor.codigo && l.que === mayor.que;
    return conTotales({ id, titulo, efectos, bloques: bloques.map(([t, f]) => ({ t, ls: suyas.filter(f) })).filter(b => b.ls.length)
      .map(({ t, ls }) => conTotales({ titulo: t, lineas: paraVer(ls) }, ls)) }, suyas);
  }).filter(p => p.bloques.length);
  const neto = { ant: fila.netoAnt, act: fila.netoAct, dif: centavos(fila.netoAct - fila.netoAnt), pct: variacion(fila.netoAnt, fila.netoAct) };
  return { partes, neto, meses: { ant: results.mesAnterior, act: results.period }, corte: /^[\d.,]+$/.test(results.umbralPct || '') ? `${results.umbralPct} %` : '' };
}

export const conPorcentaje = (v) => `${v > 0 ? '+' : ''}${v.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} %`;
const conSigno = (v) => `${v > 0 ? '+' : ''}${formatAmount(v)}`;
const pesos = (v) => formatAmount(Math.abs(v));
const mesLlano = (period) => (period ? periodToLabel(period).split(' ')[0].toLowerCase() : 'el mes anterior');

/** Un descuento que en alguno de los dos meses fue una devolución. */
const devuelve = (x) => x.descuento && (x.recibo.ant > 0 || x.recibo.act > 0);

/** Un concepto, como lo diría quien liquida: «cobró Bono, 714.286,00», «Sueldo básico subió 470.386,00 (+10,14 %)». */
function decir(x, parte, antes) {
  if (x.que === 'ant') return x.dif > 0 ? `en ${antes} se le había descontado un anticipo sin uno pagado, ${pesos(x.dif)}` : `se le descontó un anticipo sin uno pagado, ${pesos(x.dif)}`;
  if (x.que === 'otra') return `en otra empresa había cobrado ${pesos(x.ant || x.act)}`;
  if (parte.id === 'retro') return `${x.nombre} ${conSigno(x.dif)}`;
  if (x.descuento && devuelve(x)) {
    const { ant, act } = x.recibo;
    if (act > 0 && ant > 0) return `le devolvieron ${act > ant ? 'más' : 'menos'} ${x.nombre}, ${pesos(act - ant)}`;
    if (act > 0) return `le devolvieron ${x.nombre}, ${pesos(act)}${ant ? `, y en ${antes} le habían descontado ${pesos(ant)}` : ''}`;
    return act ? `le descontaron ${x.nombre}, ${pesos(act)}, y en ${antes} le habían devuelto ${pesos(ant)}` : `en ${antes} le habían devuelto ${x.nombre}, ${pesos(ant)}`;
  }
  // Un haber que resta se lee como un descuento.
  if (x.descuento || (Math.min(x.ant, x.act) < 0 && Math.max(x.ant, x.act) <= 0)) {
    const de = x.nombre === APORTES || x.nombre === LEY ? x.nombre : /^(desc|dto|ret|embargo|cuota)/i.test(x.nombre) ? x.nombre : `descuento de ${x.nombre}`;
    return `${x.dif > 0 ? 'menos' : 'más'} ${de}, ${pesos(x.dif)}`;
  }
  if (!x.ant) return `cobró ${x.nombre}, ${formatAmount(x.act)}`;
  if (!x.act) return `no cobró ${x.nombre}, que en ${antes} fue ${formatAmount(x.ant)}`;
  const p = variacion(x.ant, x.act);
  return `${x.nombre} ${x.dif > 0 ? 'subió' : 'bajó'} ${pesos(x.dif)}${p === null ? '' : ` (${conPorcentaje(p)})`}`;
}

/**
 * Los que alcanzan para explicar la parte: casi todo lo que se movió, y no más de tres. Los aportes y Ganancias acompañan a lo
 * que se cobró: si van para el mismo lado se dicen juntos, y al final.
 */
function losQueExplican(efectos) {
  // Dos conceptos que se anulan entre sí al centavo (las vacaciones y su descuento) no explican nada.
  const xs = [...efectos];
  for (let i = 0; i < xs.length; i++) {
    const j = xs.findIndex((x, n) => n > i && centavos(x.dif + xs[i].dif) === 0);
    if (j > 0) { xs.splice(j, 1); xs.splice(i--, 1); }
  }
  const deLey = xs.filter(x => x.nombre === APORTES || x.nombre === GANANCIAS), juntos = deLey.length === 2 && deLey[0].dif * deLey[1].dif > 0 && !deLey.some(devuelve);
  const ley = juntos ? [{ ...deLey[0], nombre: LEY, ...Object.fromEntries(['ant', 'act', 'dif'].map(k => [k, centavos(deLey[0][k] + deLey[1][k])])) }] : deLey;
  const todos = [...xs.filter(x => !deLey.includes(x)), ...ley].sort((a, b) => Math.abs(b.dif) - Math.abs(a.dif));
  const total = todos.reduce((s, x) => s + Math.abs(x.dif), 0), out = [];
  let van = 0;
  for (const x of todos) {
    if (out.length === MAX_EN_EL_RESUMEN || van >= total * 0.95 || (out.length && Math.abs(x.dif) < total * 0.05)) break;
    out.push(x);
    van += Math.abs(x.dif);
  }
  return [...out.filter(x => !ley.includes(x)), ...out.filter(x => ley.includes(x))];
}

/**
 * Por qué el control lo marcó, o por qué no. `aparte`: no es lo de siempre (los Fijos o habituales pasaron el corte) y hay que
 * decirlo junto al resumen; lo de siempre ya se ve en su porcentaje.
 */
function motivo(fila, { partes, corte }, antes) {
  const limite = corte ? `el corte de ${corte}` : 'el corte';
  const varia = (v) => `${v > 0 ? 'subieron' : v < 0 ? 'bajaron' : 'no cambiaron'}${v ? ` ${conPorcentaje(Math.abs(v)).slice(1)}` : ''}`;
  const falta = fila.anticipoSinPagar ? `se le descontó un anticipo y ${formatAmount(fila.anticipoSinPagar)} no tienen uno pagado que los cubra.` : '';
  // Si el anticipo ya está entre las causas, no se dice dos veces.
  const anticipo = falta && !partes.some(p => losQueExplican(p.efectos).some(x => x.que === 'ant')) ? May(falta) : '';
  const con = (texto, aparte) => ({ motivo: [anticipo, texto].filter(Boolean).join(' '), aparte: !!anticipo || (aparte && !!texto) });
  if (!fila.netoAnt) return con('', false);
  if (fila.marcaPorHaberes) return con(`Aparece porque sus haberes habituales ${varia(fila.varHhPct)}, más que ${limite}, y el neto lo tapa.`, true);
  if ((fila.varHabPct ?? null) === null) return con(fila.alerta ? `Aparece porque el neto varió más que ${limite}: en ${antes} no cobró Fijos o habituales con qué comparar.` : '', true);
  const pasa = fila.alerta && !/^La variación queda dentro del umbral/.test(fila.obs || '');
  if (pasa) return con(`Aparece porque los Fijos o habituales ${varia(fila.varHabPct)}, más que ${limite}.`, false);
  if (falta) return { motivo: `Aparece porque ${falta}`, aparte: true };
  return con(partes.length > 1 ? `Los Fijos o habituales ${varia(fila.varHabPct)}: no pasan ${limite}.` : `No pasa ${limite}.`, false);
}

/**
 * Qué pasó con el neto, para decidir sin abrir la cuenta: cuánto más o menos cobró y por qué, de lo que más pesa a lo que menos.
 * Las causas son las partes del neto y suman la diferencia entera, también la que el control no mira para marcar.
 *
 * @returns {{ titulo: string, pct: number|null, causas: { id:string, nombre:string, ant:number, dif:number, pct:number|null, texto:string, principal:string }[], motivo: string, aparte: boolean }}
 */
export function resumenDeRecibo(fila, recibo) {
  const { neto, partes, meses } = recibo, antes = mesLlano(meses.ant);
  const titulo = !fila.netoAnt ? `Cobró ${formatAmount(fila.netoAct)} y en ${antes} no tuvo neto`
    : neto.dif ? `Cobró ${pesos(neto.dif)} ${neto.dif > 0 ? 'más' : 'menos'} que en ${antes}` : `Cobró lo mismo que en ${antes}`;
  const causas = partes.filter(p => Math.abs(p.dif) > REDONDEO).sort((a, b) => Math.abs(b.dif) - Math.abs(a.dif)).map(p => {
    const mayor = p.efectos.find(x => x.nombre !== APORTES) || p.efectos[0];
    return { id: p.id, nombre: p.titulo, ant: p.ant, dif: p.dif, pct: p.pct, principal: mayor?.nombre || '', texto: May(losQueExplican(p.efectos).map(x => decir(x, p, antes)).join('; ')) };
  });
  return { titulo, pct: neto.pct, causas, ...motivo(fila, recibo, antes) };
}

/** El mismo resumen, en un párrafo: para el modo revisión, los motivos y el Detalle. */
export function fraseDeRecibo(fila, recibo) {
  const { titulo, pct, causas, motivo: porQue } = resumenDeRecibo(fila, recibo);
  return [`${titulo}${pct ? ` (${conPorcentaje(pct)})` : ''}.`, ...causas.map(c => `${c.nombre} ${conSigno(c.dif)}${c.texto ? `: ${c.texto}` : ''}.`), porQue].filter(Boolean).join(' ');
}
