// currency.js — Todo lo relacionado con números y moneda
//
// Los Excels argentinos usan punto como separador de miles y coma como decimal:
//   "50.000,75" significa cincuenta mil con 75 centavos.
// JavaScript usa el sistema anglosajón: punto decimal, sin puntos de miles.
// Esta utilidad traduce entre los dos mundos.

/**
 * Convierte una celda a número **para comparar**, o `null` si no hay dato.
 *
 * `null` no es `0` (ver CLAUDE.md): `null` = la celda está vacía o no es un
 * número, `0` = hay dato y vale cero.
 *
 * Reemplaza las 7 copias que había en los módulos de control (D-042). Las 6
 * copias naive hacían `Number(v)`, que da `null` para `"1.234,56"`; la de
 * `variaciones.js` era el único parser es-AR completo, pero adoptarla a ciegas
 * rompía al revés: con SheetJS la celda de un .xlsx real llega ya como número,
 * y `"1234.56"` leído como es-AR daría `123456`. Así que el criterio **no es
 * elegir un bando**, es distinguir los dos casos:
 *
 *   - `1234.56` (number, viene de SheetJS)        → 1234.56, sin tocar
 *   - `"1.234,56"` (string es-AR, Tabulado HTML)  → 1234.56
 *   - `"1.234"`    (miles es-AR, grupos de 3)     → 1234
 *   - `"1234.56"`  (string con punto decimal)     → 1234.56
 *   - `"(1.234,56)"` / `"-1.234,56"`              → -1234.56
 *   - `"1.234,56-"`                               → -1234.56
 *   - `"500.-"`, `"1.234,-"` (sin centavos)       → 500, 1234
 *   - `""`, `"-"`, `"Null"`, `"abc"`, `undefined` → null
 *
 * Cuando aparecen los dos separadores, el **último** es el decimal y el otro es
 * de miles — así `"1.234,56"` y `"1,234.56"` dan lo mismo sin adivinar locale.
 * Con un solo punto, se lee como separador de miles sólo si forma grupos de tres
 * exactos (`1.234`, `12.345.678`); si no, es decimal (`1234.56`, `1.5`, `0.125`).
 *
 * El menos vale adelante, atrás (`"1.234,56-"`) o después de la moneda
 * (`"$ -1.234,56"`), con el guion común o el tipográfico. El guion que sigue a la
 * coma o al punto del final (`"500.-"`) no es un menos: dice que no hay centavos.
 * Lo que trae letras,
 * guiones o barras en el medio (una fecha, un CUIL, "Sector 12", "12-B") **no es un
 * importe** y da `null`: antes se juntaban los dígitos sueltos y salía un número
 * inventado. Para saber si ese `null` es una celda vacía o una que no se pudo
 * leer, está `isUnreadableAmount()`.
 */
export function toNum(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;

  // `\s` incluye el espacio duro (U+00A0): los exports HTML de Meta4 lo usan como separador de miles.
  let s = value.replace(/\s+/g, ' ').replace(DASHES, '-').trim();
  if (isBlankText(s)) return null;

  // Signo, moneda y paréntesis pueden venir en cualquier orden: se pelan de a uno en cada punta.
  let negative = false;
  for (let previous = null; previous !== s;) {
    previous = s;
    // "1.234.-" y "500,-" son "sin centavos". Antes del guion no hay decimales: los puntos o comas que queden son de miles.
    s = s.replace(/([\d.,]*\d)[.,]\s?-{1,2}(?=\)?$)/, (whole, num) => (/^\d{1,3}(\.\d{3})+$|^\d{1,3}(,\d{3})+$/.test(num) ? num.replace(/[.,]/g, '')
      : /^\d+$/.test(num) ? num : whole));
    if (/^\(.*\)$/.test(s)) { negative = true; s = s.slice(1, -1).trim(); }
    if (/^-|-$/.test(s))     { negative = true; s = s.replace(/^-|-$/, '').trim(); }
    s = s.replace(/^\+|\+$|%$/, '').trim().replace(CURRENCY, '').trim();
  }

  const n = plainNumber(s);
  if (n === null) return null;
  return negative ? -n : n;
}

/** El guion tipográfico, el signo menos y las rayas: todos son un menos en un importe. */
const DASHES = /[\u2010-\u2015\u2212]/g;

/** La moneda, adelante o atrás del número. */
const CURRENCY = /^(?:U\$S|US\$|AR\$|USD|ARS|\$|€)|(?:U\$S|US\$|AR\$|USD|ARS|\$|€)$/i;

/** ¿El texto quiere decir "acá no hay nada"? Vacío, sólo guiones, o el "Null" que escribe Meta4. */
const isBlankText = s => /^[-\s]*$/.test(s) || /^null$/i.test(s);

/** Un número sin signo ni moneda, o `null` si no tiene forma de número. */
function plainNumber(text) {
  // Notación científica: Excel la escribe así cuando la columna quedó angosta (1,5E+06).
  if (/^\d([.,]\d+)?E[+-]\d{1,3}$/i.test(text)) return finiteOrNull(text.replace(',', '.'));

  // Un espacio sólo puede separar miles: "1 234,56" sí, "20 345678" no.
  let s = text;
  if (/ /.test(s)) {
    if (!/^\d{1,3}( \d{3})+([.,]\d*)?$/.test(s)) return null;
    s = s.replace(/ /g, '');
    return finiteOrNull(s.replace(',', '.'));
  }
  if (!/^[\d.,]+$/.test(s) || !/\d/.test(s)) return null;

  const dots = (s.match(/\./g) || []).length;
  const commas = (s.match(/,/g) || []).length;
  if (dots && commas) {
    // Los miles van en grupos de tres; si no, no hay forma de saber qué número es.
    if (/^\d+(\.\d{3})+,\d*$/.test(s)) return finiteOrNull(s.replace(/\./g, '').replace(',', '.')); // es-AR
    if (/^\d+(,\d{3})+\.\d*$/.test(s)) return finiteOrNull(s.replace(/,/g, ''));                    // en-US
    return null;
  }
  // Una sola coma es decimal; varias sólo pueden ser separadores de miles.
  if (commas === 1) return finiteOrNull(s.replace(',', '.'));
  if (commas > 1)   return /^\d{1,3}(,\d{3})+$/.test(s) ? finiteOrNull(s.replace(/,/g, '')) : null;
  // Con un cero solo adelante no hay miles posibles: "0.125" es un decimal.
  if (dots && /^\d{1,3}(\.\d{3})+$/.test(s) && !/^0\./.test(s)) return finiteOrNull(s.replace(/\./g, ''));
  return dots > 1 ? null : finiteOrNull(s);
}

function finiteOrNull(text) {
  const n = Number(text);
  return text !== '' && Number.isFinite(n) ? n : null;
}

/**
 * ¿La celda tiene algo escrito que **no** se puede leer como importe?
 *
 * Es la otra mitad de `toNum()`: los dos casos dan `null`, pero una celda vacía
 * (o con "-", o con el "Null" de Meta4) no tiene dato y no hay nada que avisar;
 * una con "S/D", "#N/D" o una fecha sí, y el control tiene que decir cuántas
 * son y dónde están. Nunca vale 0.
 */
export function isUnreadableAmount(value) {
  if (value === null || value === undefined) return false;
  if (typeof value === 'string' && isBlankText(value.replace(DASHES, '-').trim())) return false;
  return toNum(value) === null;
}

/** Redondea a 2 decimales (evita errores de coma flotante como 0.1+0.2=0.30000000004) */
export function redondear(num) {
  return Math.round(num * 100) / 100;
}

/**
 * Diferencia entre dos importes, o `null` si a alguno de los dos le falta el dato.
 *
 * `null` no es `0`: un lado sin dato no se compara contra nada (ver CLAUDE.md).
 * El guard es `Number.isFinite` y no `!= null` a propósito — con `!== null` un
 * `undefined` (típico de un optional chaining sobre un match que no existió) se
 * colaba y devolvía `NaN`, que después `Math.abs(NaN) > 0.01` reporta como "sin
 * diferencia" y pinta el control en verde.
 */
export function diffOrNull(a, b) {
  return (Number.isFinite(a) && Number.isFinite(b)) ? a - b : null;
}

// Un formato por cantidad de decimales, y no uno por celda: armarlo es lo caro, y con miles de filas se nota.
const formatos = new Map();
function formatoDe(decimales) {
  if (!formatos.has(decimales)) {
    formatos.set(decimales, new Intl.NumberFormat('es-AR', { minimumFractionDigits: decimales, maximumFractionDigits: decimales }));
  }
  return formatos.get(decimales);
}

/** Formatea un número como moneda argentina: 50000.75 → "50.000,75" */
export function formatAmount(value, decimales = 2) {
  if (value === null || value === undefined || isNaN(value)) return '—';
  return formatoDe(decimales).format(value);
}

/**
 * Formatea una diferencia con signo, SIN etiquetas: "+$ 1.234,50" / "-$ 500,00".
 * Es la versión que va donde el texto se escapa antes de entrar al HTML (los
 * `detail` de `renderChecks`, por ejemplo): ahí `formatDiff` se vería como el
 * `<span>` crudo en pantalla.
 */
export function formatDiffText(value) {
  if (value === 0) return '$ 0,00';
  return `${value > 0 ? '+' : '-'}$ ${formatAmount(Math.abs(value))}`;
}

/**
 * Formatea una diferencia con signo y color: +1.234,50 en verde, -500,00 en rojo.
 * Devuelve HTML — sólo sirve en los slots que insertan crudo (`right` de
 * `renderIssues`, celdas de tabla). Para todo lo demás, `formatDiffText`.
 */
export function formatDiff(value) {
  const tone = value < 0 ? 'text-danger' : 'text-success';
  return `<span class="${tone}">${formatDiffText(value)}</span>`;
}

/** Formatea un porcentaje con signo: +1,23% o -0,45% */
export function formatPct(value) {
  if (value === null || value === undefined || isNaN(value)) return '—';
  const sign = value > 0 ? '+' : '';
  return `${sign}${new Intl.NumberFormat('es-AR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)}%`;
}
