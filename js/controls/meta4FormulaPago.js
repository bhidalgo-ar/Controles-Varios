// meta4FormulaPago.js — ¿Una fórmula de Meta4 paga el valor cargado, o lo calcula con otros conceptos?
//
// La usa Valores forzados (11, D-174). Sigue la fórmula renglón por renglón y anota de dónde sale cada
// variable: del valor cargado (el propio concepto, VAL_FASE_ALTA, o RESULTADO sin asignar) o de otros
// conceptos. Mira todo lo que puede devolver (`acaba(…)`). Los conceptos que sólo aparecen en una condición no
// cuentan. No hace la cuenta: sólo dice de qué depende.
//
// Ante la duda contesta que no. Si algo no se entiende (un bloque sin cerrar, una sentencia desconocida), o si
// UN camino puede devolver el valor cargado, el control sigue marcando legajo por legajo: mejor un aviso de más
// que esconder un pago mal hecho.

const PROPIO = 1, OTRO = 2;
class NoSeEntiende extends Error {}
const fallar = () => { throw new NoSeEntiende(); };

const TOKEN_RE = /\n|"[^"\n]*"|##\d+|@@\d+|[#@]\d+|\d+(?:[.,]\d+)?|[\p{L}_][\p{L}\w]*(?:\.+[\p{L}_][\p{L}\w]*)*|<>|<=|>=|[-+*/^=<>()[\],;:&%]/gu;
const PALABRAS = new Set(['si', 'if', 'sino', 'else', 'entonces', 'then', 'finsi', 'desde', 'for', 'hasta', 'to', 'siguiente', 'next',
  'mientras', 'while', 'finmientras', 'acaba', ';']);
const NO_LEIDAS = new Set(['segun', 'según', 'caso', 'select', 'case', 'repetir', 'repeat', 'goto', 'ir', 'hacer', 'do']);

function tokens(texto) {
  const limpio = texto.replace(/\r\n?/g, '\n').replace(/'[^\n]*/g, '').toLowerCase()
    .replace(/(?<![\p{L}\w])(?:fin|end)[ \t]*(?:si|if)(?![\p{L}\w])/gu, ' finsi ')
    .replace(/(?<![\p{L}\w])(?:(?:fin|end)[ \t]*(?:mientras|while)|wend)(?![\p{L}\w])/gu, ' finmientras ');
  if (limpio.replace(TOKEN_RE, '').trim()) fallar();       // quedó algo que no es de este lenguaje
  const out = limpio.match(TOKEN_RE) || [];
  if (out.some(t => NO_LEIDAS.has(t))) fallar();
  return out;
}

const esNombre = (t) => t !== undefined && /^[\p{L}_]/u.test(t) && !PALABRAS.has(t);
const esRef = (t) => t !== undefined && /^[#@]\d/.test(t);
const claveRef = (t) => `#${Number(t.slice(1))}`;
const esOperando = (t) => t !== undefined && (/^["\d)\]#@]/.test(t) || esNombre(t));
/** Dos estados que se juntan después de una condición: cada variable depende de lo que dependía en cualquiera. */
function juntar(a, b, sinAsignar) {
  if (!a || !b) return a || b;
  const out = new Map();
  for (const k of new Set([...a.keys(), ...b.keys()])) out.set(k, (a.get(k) ?? sinAsignar(k)) | (b.get(k) ?? sinAsignar(k)));
  return out;
}
const iguales = (a, b) => !!a === !!b && (!a || (a.size === b.size && [...a].every(([k, v]) => b.get(k) === v)));

/**
 * ¿La fórmula calcula el concepto `id` con otros conceptos, sin ningún camino que devuelva el valor cargado?
 *
 * @param {string} texto - la fórmula entera, con sus comentarios
 * @param {string|number} id - el concepto de la fórmula
 */
export function calculaConOtros(texto, id) {
  try {
    const devuelve = recorrer(tokens(texto), `#${Number(id)}`);
    return devuelve.length > 0 && devuelve.every(m => !(m & PROPIO)) && devuelve.some(m => m & OTRO);
  } catch (err) {
    if (err instanceof NoSeEntiende || err instanceof RangeError) return false;
    throw err;
  }
}

/** Recorre la fórmula y devuelve de qué depende cada cosa que puede pagar. El estado es null cuando ya devolvió. */
function recorrer(ts, propio) {
  const devuelve = [];
  const terminaEnElConcepto = new RegExp(`(?<!\\d)${propio.slice(1)}$`);
  const sinAsignar = (k) => {
    if (k === propio || k === 'resultado' || k.startsWith('val_fase_alta') || (k[0] !== '#' && terminaEnElConcepto.test(k))) return PROPIO;
    return k[0] === '#' ? OTRO : 0;
  };
  let i = 0;
  const saltar = () => { while (ts[i] === '\n' || ts[i] === ';') i++; };
  /** Si acá arranca una asignación, dónde está su `=`; si no, -1. */
  const igualDe = (j) => {
    if (!esNombre(ts[j]) && !esRef(ts[j])) return -1;
    let k = j + 1;
    if (ts[k] === '[') { while (ts[k] !== ']') { if (ts[k] === undefined || ts[k] === '\n') return -1; k++; } k++; }
    return ts[k] === '=' ? k : -1;
  };

  /** Lee una expresión y dice de qué depende. Sigue en el renglón de abajo si quedó abierta un paréntesis o una cuenta. */
  function expresion(estado) {
    let m = 0, abiertos = 0, antes, leidos = 0;
    for (; i < ts.length; i++) {
      const t = ts[i];
      if (t === '\n') { if (abiertos || (antes !== undefined && !esOperando(antes))) continue; break; }
      if (!abiertos && (PALABRAS.has(t) || (esOperando(antes) && esOperando(t)) || (esOperando(antes) && igualDe(i) >= 0))) break;
      if (abiertos && PALABRAS.has(t)) fallar();
      if (t === '(' || t === '[') abiertos++;
      else if (t === ')' || t === ']') { if (!abiertos) break; abiertos--; }
      else if (esRef(t) || esNombre(t)) { const k = esRef(t) ? claveRef(t) : t; m |= estado?.get(k) ?? sinAsignar(k); }
      antes = t; leidos++;
    }
    if (!leidos || abiertos || !esOperando(antes)) fallar();
    // La cuenta puede seguir abajo empezando por el signo.
    let k = i;
    while (ts[k] === '\n') k++;
    if (k > i && /^[-+*/^]$/.test(ts[k] || '')) fallar();
    return m;
  }
  const condicion = (...fin) => {
    for (; !fin.includes(ts[i]); i++) if (ts[i] === undefined || (PALABRAS.has(ts[i]) && ts[i] !== '\n')) fallar();
    i++;
  };

  function sentencia(estado) {
    const t = ts[i];
    if (t === 'acaba') {
      if (ts[++i] !== '(') fallar();
      i++;
      const m = expresion(estado);
      if (ts[i] !== ')') fallar();
      i++;
      if (estado) devuelve.push(m);
      return null;
    }
    if (t === 'si' || t === 'if') { i++; condicion('entonces', 'then'); return despuesDeEntonces(estado); }
    if (t === 'desde' || t === 'for') {
      i++;
      const ig = igualDe(i);
      if (ig < 0) fallar();
      const nombre = ts[i];
      i = ig + 1;
      let m = expresion(estado);
      if (ts[i] !== 'hasta' && ts[i] !== 'to') fallar();
      i++; m |= expresion(estado);
      const conIndice = estado && new Map(estado).set(nombre, m);
      const despues = bucle(conIndice, ['siguiente', 'next']);
      if (esNombre(ts[i]) && igualDe(i) < 0) i++;         // `siguiente i`
      return despues;
    }
    if (t === 'mientras' || t === 'while') { i++; condicion('\n'); return bucle(estado, ['finmientras']); }
    const ig = igualDe(i);
    if (ig >= 0) {
      const k = esRef(t) ? claveRef(t) : t, conIndice = ts[i + 1] === '[';
      i = ig + 1;
      const m = expresion(estado);
      return estado && new Map(estado).set(k, conIndice ? m | (estado.get(k) ?? sinAsignar(k)) : m);
    }
    if (esNombre(t) && ts[i + 1] === '(') { expresion(estado); return estado; }   // una llamada suelta
    return fallar();
  }
  function bloque(estado, fines) {
    for (saltar(); !fines.includes(ts[i]); saltar()) {
      if (ts[i] === undefined) fallar();
      estado = sentencia(estado);
    }
    return estado;
  }
  function renglon(estado) {
    while (![undefined, '\n', 'sino', 'else', 'finsi'].includes(ts[i])) estado = ts[i] === ';' ? (i++, estado) : sentencia(estado);
    return estado;
  }
  function despuesDeEntonces(estado) {
    const enRenglon = ts[i] !== '\n';
    const uno = enRenglon ? renglon(estado) : bloque(estado, ['sino', 'else', 'finsi']);
    let dos = estado;
    // `si … entonces x` en un renglón puede seguir abajo con su `sino`.
    if (enRenglon && ts[i] === '\n') { let k = i; while (ts[k] === '\n') k++; if (['sino', 'else'].includes(ts[k])) i = k; }
    if (['sino', 'else'].includes(ts[i])) {
      i++;
      if (ts[i] === '\n' || !enRenglon) dos = bloque(estado, ['finsi']);
      else dos = renglon(estado);
    }
    if (ts[i] === 'finsi') i++;
    else if (!enRenglon) fallar();
    return juntar(uno, dos, sinAsignar);
  }
  function bucle(estado, fines) {
    const inicio = i;
    for (let vuelta = 0; ; vuelta++) {                    // hasta que otra vuelta no cambie de qué depende nada
      i = inicio;
      const sale = juntar(estado, bloque(estado, fines), sinAsignar);
      i++;
      if (iguales(sale, estado)) return sale;
      if (vuelta > 50) fallar();
      estado = sale;
    }
  }

  let estado = new Map();
  for (saltar(); i < ts.length; saltar()) estado = sentencia(estado);
  // Sin `acaba` al final, paga lo que haya quedado en el resultado o en el concepto.
  if (estado) devuelve.push(estado.has('resultado') ? estado.get('resultado') : estado.get(propio) ?? PROPIO);
  return devuelve;
}
