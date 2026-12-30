// impactoParametro.js — Dónde impacta un parámetro de Meta4 y a qué legajos, en unas fechas sin valor o con dos valores (D-245).
//
// Sale de las fórmulas vigentes y de lo liquidado, sin ninguna lista de conceptos. Para cada concepto cuya fórmula lee el
// parámetro se busca qué hace con él: le pone tope a un importe, lo divide o lo multiplica. Con ese importe en cero el
// parámetro no cambia nada; a quien lo tuvo, le cambia la cuenta. Si la fórmula hace otra cosa, o el importe no se puede
// seguir, no se afirma: quedan los legajos que cobraron ese concepto, como los que podrían estar afectados.

const HACE = { tope: 'Tope de', divide: 'Divide', multiplica: 'Multiplica', usa: 'Lo usa la fórmula' };

const escRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const OPERANDO = '([#@]?[A-Za-z_\\u00c0-\\u024f][\\w\\u00c0-\\u024f.]*|[#@]\\d+)';
const LETRA = '[\\w\\u00c0-\\u024f.]';

/** Los renglones de la fórmula, los partidos ya juntos, con la lectura del parámetro escrita siempre igual (`#647`). */
function renglones(codigo, idc) {
  const n = `0*${escRe(idc)}`;
  return codigo.replace(/([-+*/^(,=])[ \t]*\r?\n[ \t]*/g, '$1 ').split('\n').map(l => l
    .replace(new RegExp(`VAL_[\\p{L}\\p{N}_]+\\.VALOR\\s*\\([^,()]*,\\s*${n}\\s*(?:,[^()]*)?\\)`, 'giu'), `#${idc}`)
    .replace(new RegExp(`(?<![#@])[#@]${n}(?!\\d)`, 'g'), `#${idc}`));
}

/** Las sentencias de un renglón (`si … entonces a = 1: b = 2 sino c = 3`); la que arranca con «si» es la condición. */
const sentencias = (linea) => linea.split(/\b(?:entonces|then|sino|else)\b|:/i).map(x => x.trim()).filter(x => x && !/^(si|if)\b/i.test(x));

/** ¿La fórmula nombra al número del parámetro de una forma que no se reconoce? `Lee…(647)`, `VAL_X.OTRA(…, 647)`, `##647`. */
const otraLectura = (codigo, idc) => new RegExp(`(?<![\\w.#@])0*${escRe(idc)}(?![\\d.,]*\\d)|[#@]{2}0*${escRe(idc)}(?!\\d)`).test(renglones(codigo, idc).join('\n'));

/** ¿Alguna fórmula lee el parámetro de una sociedad escrita a mano? Entonces les toca también a los de las otras. */
export const sociedadFija = (idc, formulas) => [...formulas.values()].some(t => new RegExp(`VAL_[\\p{L}\\p{N}_]+\\.VALOR\\s*\\(\\s*["'][^,()]*,\\s*0*${escRe(idc)}\\s*[,)]`, 'iu').test(t));

/** Qué hace un renglón con el parámetro: `[{ hace, operando }]`, o `null` si alguna de las veces que lo nombra no se entiende. */
function usosDe(linea, idc) {
  if (linea.includes('^')) return null;
  const P = `#${escRe(idc)}(?!\\d)`, veces = new Set([...linea.matchAll(new RegExp(P, 'g'))].map(m => m.index)), usos = [];
  // Un importe que divide (`1 / x * #5`) no deja la cuenta en cero cuando vale cero.
  const formas = [
    ['tope', new RegExp(`\\blimmax\\s*\\(\\s*${OPERANDO}\\s*,\\s*${P}\\s*\\)`, 'gi')],
    ['divide', new RegExp(`(?<!${LETRA}|[#@]|/\\s*)${OPERANDO}\\s*/\\s*${P}`, 'gi')],
    ['multiplica', new RegExp(`(?<!${LETRA}|[#@]|/\\s*)${OPERANDO}\\s*\\*\\s*${P}`, 'gi')],
    ['multiplica', new RegExp(`(?<!/\\s*)${P}\\s*\\*\\s*${OPERANDO}(?!${LETRA}|\\()`, 'gi')],
  ];
  const vistas = new Set();
  for (const [hace, re] of formas) for (const m of linea.matchAll(re)) {
    usos.push({ hace, operando: m[1] });
    vistas.add(m.index + new RegExp(P).exec(m[0]).index);
  }
  return [...veces].every(i => vistas.has(i)) ? usos : null;
}

/** Las funciones que no cambian las variables que reciben. Cualquier otra podría. */
const NO_CAMBIAN = /^(limmax|limmin|acaba|si|sino|and|or|not|y|o)$/i;

/**
 * Los conceptos de los que sale un importe de la fórmula: si todos están en cero, el importe es cero. `null` si no se puede
 * afirmar (viene de un acumulado, de otra tabla, de una cuenta con números fijos, de una función o del propio parámetro).
 */
function origenDe(operando, lineas, idc, vistos = new Set()) {
  const nombre = `(?<!${LETRA}|[#@])${/^[#@]/.test(operando) ? `[#@]0*${Number(operando.slice(1))}` : escRe(operando)}(?!${LETRA})`;
  const asignaciones = [];
  for (const l of lineas) {
    if (!new RegExp(nombre, 'i').test(l)) continue;
    if ([...l.matchAll(/([\w\u00c0-\u024f.]+)\s*\(/g)].some(m => !NO_CAMBIAN.test(m[1]))) return null;
    for (const x of sentencias(l)) {
      const m = new RegExp(`^${nombre}\\s*=(.*)$`, 'i').exec(x);
      if (m) asignaciones.push(m[1].trim());
    }
  }
  if (/^[#@]\d+$/.test(operando)) {
    // El concepto que la propia fórmula cambia ya no es el que quedó en el acumulado.
    const id = String(Number(operando.slice(1)));
    return id === idc || asignaciones.length ? null : new Set([id]);
  }
  const clave = operando.toLowerCase();
  // `x = x + #123`: la vuelta sobre sí misma no agrega nada.
  if (vistos.has(clave)) return new Set();
  if (operando.includes('.') || vistos.size > 8) return null;
  const out = new Set(), con = new Set([...vistos, clave]);
  for (const cuenta of asignaciones) {
    if (/^0+([.,]0+)?$/.test(cuenta)) continue;
    if (!/^[-+*\s()#@\w\u00c0-\u024f]+$/.test(cuenta) || /[\w\u00c0-\u024f]\s*\(/.test(cuenta) || /[#@]{2}/.test(cuenta)) return null;
    for (const [parte] of cuenta.matchAll(/[#@]?[\w\u00c0-\u024f]+/g)) {
      const suyo = /^\d/.test(parte) ? null : origenDe(parte, lineas, idc, con);
      if (!suyo) return null;
      suyo.forEach(x => out.add(x));
    }
  }
  return asignaciones.length && out.size ? out : null;
}

/**
 * @param {object} o
 * @param {string} o.idc  el concepto del parámetro
 * @param {Map<string, string>} o.formulas  concepto → código de su fórmula, sin comentarios
 * @param {Iterable<string>} o.lectores  los conceptos cuya fórmula lo lee, sin él mismo
 * @param {(id: string) => string|null} o.columnaDe  la columna del acumulado donde queda un concepto, si queda
 * @param {(id: string) => string} o.nombreDe
 * @param {{ leg: string, cols: Map<string, number> }[]} o.pagas  las pagas de las fechas en cuestión
 * @param {boolean} [o.incompletas]  hubo importes que no se pudieron leer: nada se afirma
 * @param {boolean} o.sumaATotales  el propio parámetro va a un total de la liquidación: su valor es plata, además de lo que haga en las fórmulas
 * @returns {{ usos: { concepto: string, nombre: string, que: string, legajos: string[]|null, segura: boolean }[], legajos: string[], segura: boolean }}
 *   `usos`: uno por concepto que lo lee, con `legajos` en `null` si no se sabe quién lo cobró; `segura`: se sabe a quién le cambia la cuenta; `legajos`: a cuáles les cambia la cuenta o, si no es `segura`, a cuáles se la podría cambiar
 */
export function impactoDe({ idc, formulas, lectores, columnaDe, nombreDe, pagas, sumaATotales, incompletas = false }) {
  const conAlgo = (cols) => [...new Set(pagas.filter(p => cols.some(c => Math.abs(p.cols.get(c) || 0) > 1e-7)).map(p => p.leg))]
    .sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
  const rotulo = (id) => `${id} ${nombreDe(id)}`.trim();
  // Quien lo lee de una forma que no se reconoce también cuenta, sin afirmar qué hace.
  const leen = new Set([...lectores, ...[...formulas].filter(([k, t]) => k !== idc && /\bLee|VAL_/i.test(t) && otraLectura(t, idc)).map(([k]) => k)]);
  const usos = [...leen].sort((a, b) => Number(a) - Number(b)).map(id => {
    const lineas = renglones(formulas.get(id) || '', idc), suyas = lineas.filter(l => new RegExp(`#${escRe(idc)}(?!\\d)`).test(l));
    const partes = suyas.map(l => usosDe(l, idc)), base = { concepto: id, nombre: nombreDe(id) };
    const origenes = partes.every(Boolean) ? partes.flat().map(u => ({ ...u, de: origenDe(u.operando, lineas, idc) })) : [];
    const cols = origenes.map(u => u.de && [...u.de].map(columnaDe));
    if (!incompletas && !otraLectura(formulas.get(id) || '', idc) && suyas.length && origenes.length && cols.every(cs => cs && cs.every(Boolean))) {
      const que = [...new Set(origenes.map(u => `${HACE[u.hace]} ${[...u.de].map(rotulo).join(' + ')}`))].join('. ');
      return { ...base, que, legajos: conAlgo(cols.flat()), segura: true };
    }
    const col = columnaDe(id);
    return { ...base, que: HACE.usa, legajos: col ? conAlgo([col]) : null, segura: false };
  });
  const propia = sumaATotales ? columnaDe(idc) : null;
  if (sumaATotales) usos.unshift({ concepto: idc, nombre: nombreDe(idc), que: 'Se paga o se descuenta', legajos: propia ? conAlgo([propia]) : null, segura: false });
  const legajos = [...new Set(usos.flatMap(u => u.legajos || []))].sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
  return { usos, legajos, segura: usos.length > 0 && usos.every(u => u.segura) };
}

/** Si el parámetro no le cambió la cuenta a nadie, y se sabe. */
export const nadieLoUso = (impacto) => !!impacto && impacto.segura && !impacto.legajos.length;

const cuantos = (n) => `${n.toLocaleString('es-AR')} ${n === 1 ? 'legajo' : 'legajos'}`;

/** A quién afecta, en una celda. */
export function aQuien(impacto) {
  if (!impacto) return '';
  const { segura, legajos, usos } = impacto, n = legajos.length;
  if (segura) return n ? cuantos(n) : 'A nadie';
  return n && usos.every(u => u.legajos) ? `Hasta ${cuantos(n)}` : 'No se sabe';
}

/** Lo mismo, por uno de los conceptos que lo usan. En cero para todos no es «a nadie»: puede ser justo porque falta el valor. */
export function aQuienPorUso({ legajos, segura }) {
  if (!legajos) return 'No se sabe';
  if (!legajos.length) return segura ? 'A nadie' : 'Dio cero en todos';
  return segura ? cuantos(legajos.length) : `Hasta ${cuantos(legajos.length)}`;
}
