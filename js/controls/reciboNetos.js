// reciboNetos.js — La liquidación de los dos meses de un legajo, para la Variación de netos (D-220).
//
// El control compara el neto sin retroactivos, anticipos ni conceptos no habituales, y hasta acá sólo mostraba el
// resultado y un párrafo. Esto guarda, por concepto, lo que se le liquidó en cada mes, y lo parte igual que el
// control: lo que se compara y lo que no. No calcula nada nuevo: cada parte tiene que dar el importe que el control ya
// informó. Lo que no llegue a explicar un concepto sale como «Sin identificar», nunca escondido.
//
// En la corrida queda `fila.recibo` (renglones cortos) y `results.conceptosRecibo` (columna → número y nombre); una
// corrida guardada antes no los trae y se ve como se veía.

import { formatAmount } from '../utils/currency.js';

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
  devAp: 'Aportes de lo que no se compara',
  devIg: 'Ganancias de lo que no se compara',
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
const APORTES = 'aportes y cuota sindical';
/** Hasta cuánto es el redondeo de las pagas del mes. */
const REDONDEO = 5;
const nombreParaJuntar = (l) => (l.esAporte ? APORTES : l.esIg ? 'Ganancias' : l.nombre);
/** Cuántos conceptos se nombran de cada lado en la frase. */
const MAX_EN_LA_FRASE = 3;

/**
 * El recibo de una fila, listo para dibujar. `null` si la corrida no lo guardó.
 *
 * @returns {null | { bloques: object[], movio: object[], compensa: object[],
 *   compara: {ant:number, act:number}, neto: {ant:number, act:number}, meses: {ant:string, act:string} }}
 *   `movio` y `compensa`: `{ nombre, dif, descuento }`, lo que fue en el sentido de la variación y lo que fue en contra.
 *   `bloques`: `{ id, titulo, ant, act, lineas:[{ codigo, nombre, ant, act, dif, movio }] }`
 */
export function leerRecibo(fila, results) {
  if (!fila?.recibo?.length || !results?.conceptosRecibo) return null;
  const cat = results.conceptosRecibo;
  const lineas = fila.recibo.map(([grupo, que, ant, act]) => {
    const c = cat[que];
    // Los conceptos vienen con decimales y el neto se redondea, una vez por paga: unos pesos no son algo sin explicar.
    const redondeo = que === 'resto' && Math.max(Math.abs(ant), Math.abs(act)) <= REDONDEO;
    return { grupo, que, habitual: c?.[4] === 1, codigo: c?.[0] || '', nombre: redondeo ? 'Redondeo' : RENGLONES[que] || c?.[1] || `Columna ${que}`,
      esAporte: c?.[2] === 'ap' || que === 'devAp', esIg: c?.[2] === 'ig' || que === 'devIg', haber: c ? c[3] === 1 : que === 'devAp' || que === 'devIg' ? false : null, ant, act, dif: centavos(act - ant) };
  });
  const suma = (ls, k) => centavos(ls.reduce((s, l) => s + l[k], 0));
  const bloque = (id, titulo, ls) => ({ id, titulo, lineas: ls, ant: suma(ls, 'ant'), act: suma(ls, 'act'), dif: centavos(suma(ls, 'act') - suma(ls, 'ant')) });
  const orden = (a, b) => (a.codigo ? 0 : 1) - (b.codigo ? 0 : 1) || (Number(a.codigo) || 0) - (Number(b.codigo) || 0) || a.nombre.localeCompare(b.nombre);
  const de = (f) => lineas.filter(f).sort(orden);
  const seCompara = lineas.filter(l => l.grupo === 'c');

  const compara = { ant: suma(seCompara, 'ant'), act: suma(seCompara, 'act') };
  const neto = { ant: fila.netoAnt, act: fila.netoAct };
  for (const x of [compara, neto]) x.dif = centavos(x.act - x.ant);

  // Sobre qué se explica, que es lo que el control miró para marcarlo: el neto que se compara; si el mes anterior no lo
  // hay, el neto entero; y si lo marcaron sus haberes habituales, ésos.
  const porElNetoEntero = !fila.marcaPorHaberes && (fila.varHabPct ?? null) === null;
  const miradas = porElNetoEntero ? lineas : seCompara;
  const esCausa = (l) => miradas.includes(l) && (!fila.marcaPorHaberes || (l.haber === true && l.habitual));
  // Por concepto, con los aportes juntos y Ganancias neta de lo que se le devolvió.
  const efectos = (ls) => {
    const porNombre = new Map();
    for (const l of ls) {
      const k = nombreParaJuntar(l);
      const x = porNombre.get(k) || { que: l.que, nombre: k, dif: 0, ant: 0, act: 0, descuento: l.haber === false };
      for (const c of ['ant', 'act', 'dif']) x[c] = centavos(x[c] + l[c]);
      porNombre.set(k, x);
    }
    return [...porNombre.values()].filter(x => Math.abs(x.dif) > REDONDEO).sort((a, b) => Math.abs(b.dif) - Math.abs(a.dif));
  };
  const sentido = Math.sign(fila.marcaPorHaberes ? (fila.hhAct ?? 0) - (fila.hhAnt ?? 0) : porElNetoEntero ? neto.dif : compara.dif) || 1;
  const elegir = (xs) => {
    const todo = xs.reduce((s, x) => s + Math.abs(x.dif), 0);
    const out = [];
    let van = 0;
    for (const x of xs) {
      if (out.length === MAX_EN_LA_FRASE || van >= todo * 0.9 || (out.length && Math.abs(x.dif) < todo * 0.05)) break;
      out.push(x);
      van += Math.abs(x.dif);
    }
    return out;
  };
  const movio = elegir(efectos(miradas.filter(esCausa)).filter(x => Math.sign(x.dif) === sentido));
  const enContra = efectos(miradas).filter(x => Math.sign(x.dif) === -sentido);
  // Lo que compensa se nombra sólo si pesa: diez pesos de aportes no explican nada.
  const piso = Math.max(0, ...movio.map(x => Math.abs(x.dif))) * 0.05;
  const compensa = elegir(enContra.filter(x => Math.abs(x.dif) >= piso));
  const nombrados = new Set(movio.map(x => x.nombre));
  for (const l of lineas) l.movio = esCausa(l) && Math.abs(l.dif) > REDONDEO && nombrados.has(nombreParaJuntar(l));

  const bloques = [
    bloque('haberes', 'Haberes', de(l => l.grupo === 'c' && l.haber === true)),
    bloque('descuentos', 'Descuentos', de(l => l.grupo === 'c' && l.haber === false)),
    bloque('ajustes', 'Otros', de(l => l.grupo === 'c' && l.haber === null)),
    bloque('nohab', 'Conceptos que no cobra todos los meses', de(l => l.grupo === 'n')),
    bloque('anticipos', 'Anticipos', de(l => l.grupo === 'a')),
    bloque('retro', 'Retroactivos de meses anteriores', de(l => l.grupo === 'r')),
  ].filter(b => b.lineas.length);
  const todoSeCompara = lineas.every(l => l.grupo === 'c');
  return { bloques, movio, compensa, todoSeCompara, porElNetoEntero, compara, neto,
    meses: { ant: results.mesAnterior, act: results.period } };
}

const pct = (v) => `${v > 0 ? '+' : ''}${v.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} %`;
const conSigno = (v) => `${v > 0 ? '+' : ''}${formatAmount(v)}`;
/**
 * «Horas extras al 100 % (−1.000.000,00)» · «menos descuento de Ganancias (+200.000,00)»: un descuento que baja sube el
 * neto, y suelto no se entiende. Si en alguno de los meses fue una devolución, va sólo el nombre con su efecto.
 */
function nombrar(x) {
  const efecto = `(${conSigno(x.dif)})`;
  if (x.que === 'ant') return `${x.dif > 0 ? 'el mes anterior se le había descontado un anticipo sin uno pagado' : 'un anticipo descontado sin uno pagado'} ${efecto}`;
  if (!x.descuento || x.ant > 0 || x.act > 0) return `${x.nombre} ${efecto}`;
  const verbo = x.dif > 0 ? 'menos' : 'más';
  return `${verbo} ${/^(desc|dto|ret|embargo|cuota)/i.test(x.nombre) ? '' : 'descuento de '}${x.nombre} ${efecto}`;
}
/** Lo que no se compara, dicho adentro de una frase. */
const APARTE = { nohab: 'conceptos que no cobra todos los meses', anticipos: 'anticipos', retro: 'retroactivos' };
const lista = (xs) => xs.map(nombrar).reduce((t, x, i) => (i === 0 ? x : `${t}${i === xs.length - 1 ? ' y ' : ', '}${x}`), '');

const variacion = (x, p) => `${x.dif < 0 ? 'bajó' : x.dif > 0 ? 'subió' : 'no cambió'}${x.dif ? ` ${formatAmount(Math.abs(x.dif))}` : ''}${(p ?? null) === null ? '' : ` (${pct(p)})`}`;

/** Qué pasó con el neto del legajo, en una o dos frases. */
export function fraseDeRecibo(fila, recibo) {
  const { movio, compensa, compara, neto } = recibo;
  const porque = movio.length ? `: ${lista(movio)}` : '';
  const pero = compensa.length ? ` Del otro lado, ${lista(compensa)}.` : '';
  const anticipo = fila.anticipoSinPagar ? `Se le descontó un anticipo y ${formatAmount(fila.anticipoSinPagar)} no tienen uno pagado que los cubra. ` : '';
  const elNeto = recibo.todoSeCompara ? 'El neto' : 'Lo que se compara';
  if (!fila.netoAnt) return `${anticipo}El mes anterior no tuvo neto y este mes tiene ${formatAmount(fila.netoAct)}.`;
  if (fila.marcaPorHaberes) {
    return `${anticipo}Sus haberes habituales variaron ${pct(fila.varHhPct)}${porque}. ${elNeto} ${variacion(compara, fila.varHabPct)}, dentro del corte.${pero}`;
  }
  if (!fila.alerta) {
    const aparte = recibo.bloques.filter(b => b.id in APARTE && Math.abs(b.dif) > REDONDEO).map(b => `${APARTE[b.id]} (${conSigno(b.dif)})`);
    return `El neto ${variacion(neto, fila.varPct)}.${aparte.length ? ` No se compara: ${aparte.join(', ')}.` : ''}${
      recibo.todoSeCompara ? ' No pasa el corte.' : ` Lo que se compara ${variacion(compara, fila.varHabPct)}: no pasa el corte.`}`;
  }
  if (recibo.porElNetoEntero) {
    return `${anticipo}El neto ${variacion(neto, fila.varPct)}${porque}.${pero} Se mira el neto entero: el mes anterior no tuvo nada para comparar.`;
  }
  return `${anticipo}${elNeto} ${variacion(compara, fila.varHabPct)}${porque}.${pero}`;
}
