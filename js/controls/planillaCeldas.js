// planillaCeldas.js — Leer las celdas de un Excel que escribió otro: letras de columna, legajos, números, fechas y meses.
//
// Lo usan la planilla del cliente con su formato (meta4PaquetePlanillas.js) y la planilla estándar (planillaEstandar.js).
// Lo que no se puede leer da null: nunca se completa.

/** La planilla (o una de sus hojas) no tiene la forma que dice el formato del cliente. */
export class NoReconozco extends Error {}

export const plural = (n, uno, muchos) => `${n} ${n === 1 ? uno : muchos}`;
export const r4 = (v) => Math.round(v * 1e4) / 1e4 || 0;
export const exacto = (v) => Math.round(v * 1e6) / 1e6 || 0;
export const sinCeros = (s) => String(s).replace(/^0+/, '') || '0';
export const esFecha = (v) => v instanceof Date && !Number.isNaN(v.getTime());
export const pad2 = (n) => String(n).padStart(2, '0');
/** Fecha de una celda (armada por `grilla`, siempre a la medianoche UTC del día de la celda) → 'AAAA-MM-DD'. */
export const ymd = (d) => d.toISOString().slice(0, 10);
export const texto = (v) => (v === null || v === undefined ? '' : esFecha(v) ? `${ymd(v)} 00:00:00` : String(v));
/** Texto para comparar encabezados y nombres: sin tildes, en minúsculas y con los espacios juntos. */
export const normTxt = (v) => texto(v).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
export const vacia = (v) => v === null || v === undefined || (typeof v === 'string' && !v.trim());
export const corto = (v, n = 40) => texto(v).trim().slice(0, n);
/** Texto de una celda para buscarlo en `valores_texto` (una celda en 0 o vacía no es un texto). */
export const textoMayus = (v) => (vacia(v) || v === 0 || v === false ? '' : texto(v).trim().toUpperCase());
export const lista = (xs, n, sep = ', ') => xs.slice(0, n).join(sep) + (xs.length > n ? ' y más' : '');
export const sinExtension = (nombre) => String(nombre).replace(/\.[A-Za-z0-9]{1,5}$/, '');

/** Letra de columna de Excel ('A', 'AB') → número de columna (1, 28). */
export function col(letra) {
  let n = 0;
  for (const ch of String(letra ?? '').trim().toUpperCase()) {
    if (ch < 'A' || ch > 'Z') throw new NoReconozco(`el formato nombra una columna que no es una letra de Excel: "${letra}"`);
    n = n * 26 + ch.charCodeAt(0) - 64;
  }
  if (!n) throw new NoReconozco('el formato tiene una columna vacía');
  return n;
}
/** Número de columna → letra de Excel. */
export function letra(n) {
  let s = '';
  while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

/** Legajo de una celda → clave para comparar (sin ceros a la izquierda). null si la celda no es un legajo. */
export function claveLegajo(v) {
  if (v === null || v === undefined || typeof v === 'boolean' || esFecha(v)) return null;
  if (typeof v === 'number') return Number.isInteger(v) && v > 0 ? String(v) : null;
  const s = String(v).trim();
  return /^\d+$/.test(s) ? sinCeros(s) : null;
}

/** Celda → número con 4 decimales (como guarda Meta4). null si la celda no es un número. */
export function numero(v) {
  if (v === null || v === undefined || typeof v === 'boolean' || esFecha(v)) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? r4(v) : null;
  const s = String(v).trim();
  if (/^-?\d+(\.\d+)?$/.test(s)) return r4(Number(s));
  if (/^-?(\d{1,3}(\.\d{3})+|\d+),\d+$/.test(s)) return r4(Number(s.replace(/\./g, '').replace(',', '.')));   // 1.234,56
  return null;
}
export const numeroO0 = (v) => numero(v) || 0;

const MESES = [
  ['january', 'enero', 'jan', 'ene'], ['february', 'febrero', 'feb'], ['march', 'marzo', 'mar'], ['april', 'abril', 'apr', 'abr'],
  ['may', 'mayo'], ['june', 'junio', 'jun'], ['july', 'julio', 'jul'], ['august', 'agosto', 'aug', 'ago'],
  ['september', 'septiembre', 'setiembre', 'sep', 'set'], ['october', 'octubre', 'oct'],
  ['november', 'noviembre', 'nov'], ['december', 'diciembre', 'dec', 'dic'],
];
const MES_DE_TEXTO = new Map(MESES.flatMap((ns, i) => ns.map(n => [n, i + 1])));
const MES_NOMBRE = MESES.map(ns => ns[1]);
const MESES_RE = [...MES_DE_TEXTO.keys()].sort((a, b) => b.length - a.length).join('|');

/** Las formas de leer un número escrito dentro de un texto: '1.234,56' tiene una; '1.500', dos (1,5 y 1500). */
function lecturas(s) {
  const seps = s.match(/[.,]/g) || [];
  if (!seps.length) return [r4(Number(s))];
  const ult = seps[seps.length - 1], p = s.lastIndexOf(ult), out = [];
  if (seps.filter(x => x === ult).length === 1) out.push(r4(Number(`${s.slice(0, p).replace(/[.,]/g, '')}.${s.slice(p + 1)}`)));
  if (new Set(seps).size === 1 && /^[1-9]\d{0,2}([.,]\d{3})+$/.test(s)) out.push(Number(s.replace(/[.,]/g, '')));
  return out;
}
/** Texto de una celda para buscarle un dato: como `normTxt`, con un solo tipo de guion. */
const txtDato = (v) => (v === true ? 'si' : typeof v === 'string' ? normTxt(v).replace(/[‐-―−]/g, '-') : '');
const MARCA = /^(si|x|yes|ok|[✓✔])[.!]?$/;
const SI_Y_ALGO = /^si ?[,;:.(-]/;
const NADA = /^(no|n[/.]?a|no (aplica|corresponde)|nada|ningun[oa]?|sin novedad(es)?|[$-]*)$/;
const LETRAS = { un: 1, una: 1, medio: 0.5, media: 0.5, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10 };
const EN_LETRAS = /\b(una?|medi[oa]|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez) (?:dias?|horas?|hs|jornadas?|semanas?|quincenas?|mes(?:es)?|sueldos?|feriados?|guardias?)\b/g;
/** Una fórmula que perdió su celda: ahí había un dato. Un #N/A no cuenta: es una búsqueda que no encontró nada. */
const ERROR_EXCEL = /^#¡?ref!$/;
const CUIL = /^\d\d-\d{7,8}-\d$/;
const FECHA = /^(\d{1,2}[/.-]\d{1,2}[/.-](\d{2}|\d{4})|(19|20)\d\d[/.-](0?[1-9]|1[0-2])([/.-]\d{1,2})?|\d{1,2}[/-]20\d\d)( \d{1,2}:\d\d(:\d\d)?)?$/;
const FECHA_CON_MES = new RegExp(`^((novedades|periodo|liquidacion|mes)( de)?:? )?((0?[1-9]|[12]\\d|3[01])( de |[ ./-]))?(${MESES_RE})\\.?(( de |[ ./-]*)(20)?[2-3]\\d)?$`);
const soloCeros = (t) => /\d/.test(t) && !/[1-9]/.test(t);
/** ¿El texto puede traer una novedad? Una marca (SI, X, VERDADERO) o algo con un número ('1$500', 'agregar un día'). Una fecha o un CUIL solos, no. */
export function textoConDato(v) {
  const t = txtDato(v);
  if (!t || numero(v) !== null) return false;
  if (ERROR_EXCEL.test(t)) return true;
  if (MARCA.test(t) || SI_Y_ALGO.test(t) || t.search(EN_LETRAS) >= 0) return true;
  return /[1-9½¼¾]/.test(t) && !FECHA.test(t) && !FECHA_CON_MES.test(t) && !CUIL.test(t);
}
/** ¿Hay algo escrito que no sea «nada»? Para la fila de una persona en una columna de novedades ('quitar' también es un pedido). */
export function textoConAlgo(v) {
  const t = txtDato(v);
  return !!t && numero(v) === null && !NADA.test(t.replace(/[.,\s]+$|\s/g, '')) && !NADA.test(t.replace(/[.,\s]+$/, '')) && (t[0] === '#' || !soloCeros(t)) && !FECHA.test(t) && !FECHA_CON_MES.test(t);
}
/**
 * ¿La celda dice ese número?
 * 'igual': es el número, solo o con su unidad ('16 hs', '$ 500'), una marca que vale 1, o '1$500' (cantidad 1 e importe, como lo pide Axton).
 * Por debajo de 1 (22,5 % es 0,225) se compara con más decimales. Un texto con una sola fecha ('Examen 18/11') puede ser 1 día.
 * 'revisar': el número está, pero en una frase, con otro signo, en otra moneda o con dos lecturas posibles: lo confirma una persona. null: no está.
 */
export function diceNumero(v, dato, tol = Math.abs(dato) < 1 ? 0.0005 : 0.01) {
  const es = (n) => n !== null && Math.abs(n - dato) <= tol;
  if (typeof v !== 'string' && v !== true) return es(numero(v)) ? 'igual' : null;
  const t = txtDato(v);
  if (MARCA.test(t)) return es(1) ? 'igual' : null;
  const solo = t.match(/^\$? ?(-?)(\d+(?:[.,]\d+)*) ?(\$|%|horas?|hs?|dias?|pesos)?\.?$/);
  if (solo) { const ns = lecturas(solo[2]).map(n => (solo[1] ? -n : n)); return !ns.some(es) ? null : ns.length === 1 ? 'igual' : 'revisar'; }
  const par = t.match(/^1 ?\$ ?(\d+(?:[.,]\d+)*)$/);
  if (par && lecturas(par[1]).length === 1 && es(lecturas(par[1])[0])) return 'igual';
  const juntos = t.replace(/(\d) (?=\d{3}(?!\d))/g, '$1');
  const hay = [t, juntos].some(x => (x.match(/(?:(?<!\d)[.,])?\d+(?:[.,]\d+)*/g) || []).some(m => lecturas(m).some(n => Math.abs(n - Math.abs(dato)) <= tol)));
  const fechas = t.match(/(?<!\d)\d{1,2}\/\d{1,2}(\/\d{2,4})?(?!\d)/g) || [];
  return hay || (dato === 1 && fechas.length === 1) || [...t.matchAll(EN_LETRAS)].some(m => LETRAS[m[1]] === Math.abs(dato)) ? 'revisar' : null;
}
/** Número entero positivo de una celda (un código de concepto), o null. */
export function codigo(v) {
  const n = numero(v);
  return n !== null && Number.isInteger(n) && n > 0 ? n : null;
}

const MES_NOMBRE_RE = () => new RegExp(`(?<![a-z])(${MESES_RE})(?![a-z])[ ._/-]*((?:20)?\\d\\d)?(?!\\d)`, 'g');

const fechaValida = (a, m, d) => {
  const x = new Date(Date.UTC(a, m - 1, d));
  return x.getUTCFullYear() === a && x.getUTCMonth() === m - 1 && x.getUTCDate() === d ? `${a}-${pad2(m)}-${pad2(d)}` : null;
};
/** Celda → 'AAAA-MM-DD'. Sirve una fecha de Excel o un texto (2026-11-10, 10/11/2026, 'November 10, 2026', '10 de noviembre de 2026'). */
export function fechaCelda(v) {
  if (esFecha(v)) return ymd(v);
  const s = normTxt(v);
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})( .*)?$/);
  if (m) return fechaValida(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (m) return fechaValida(+m[3], +m[2], +m[1]);
  m = s.match(/^([a-z]+)\.? (\d{1,2}),? (\d{4})$/);
  if (m && MES_DE_TEXTO.has(m[1])) return fechaValida(+m[3], MES_DE_TEXTO.get(m[1]), +m[2]);
  m = s.match(/^(\d{1,2}) (?:de )?([a-z]+)\.? (?:de )?(\d{4})$/);
  if (m && MES_DE_TEXTO.has(m[2])) return fechaValida(+m[3], MES_DE_TEXTO.get(m[2]), +m[1]);
  return null;
}

/**
 * Meses que nombra un texto o una fecha: [[año o null, mes]], sin repetir.
 * Primero el mes escrito con nombre ('Noviembre 2026', 'Nov26'); una
 * abreviatura de tres letras sólo vale con el año pegado. Si no hay ninguno,
 * el mes en números con su año ('2026_11', '11-2026').
 */
export function mesDeTexto(v) {
  if (esFecha(v)) { const f = ymd(v); return [[+f.slice(0, 4), +f.slice(5, 7)]]; }
  const s = normTxt(v);
  const out = [];
  const sumar = (a, m) => { if (!out.some(x => x[0] === a && x[1] === m)) out.push([a, m]); };
  for (const m of s.matchAll(MES_NOMBRE_RE())) {
    const [, nombre, anio] = m;
    if (nombre.length <= 3 && !anio) continue;
    sumar(anio ? (anio.length === 4 ? +anio : 2000 + +anio) : null, MES_DE_TEXTO.get(nombre));
  }
  if (!out.length) {
    for (const m of s.matchAll(/(?<!\d)(20\d\d)[ ._/-](0?[1-9]|1[0-2])(?!\d)/g)) sumar(+m[1], +m[2]);
    for (const m of s.matchAll(/(?<!\d)(0?[1-9]|1[0-2])[ ._/-](20\d\d)(?!\d)/g)) sumar(+m[2], +m[1]);
  }
  return out;
}
export const mesTxt = ([a, m]) => `${MES_NOMBRE[m - 1]}${a ? ` de ${a}` : ''}`;

/**
 * Cómo se abre el Excel. Las fechas NO se le piden a SheetJS como fecha
 * (`cellDates`): según la versión las arma en hora local o en UTC, y en el
 * huso de Argentina una fecha puede caer en el día anterior. Se lee el número
 * de serie de la celda y su formato (`cellNF`), y la fecha se arma acá.
 */
export const OPCIONES_LECTURA = { type: 'array', cellNF: true };
/** ¿El formato de la celda es de fecha u hora? (sin lo que va entre comillas o corchetes, le queda una letra de día, mes, año u hora) */
const esFormatoFecha = (z) => typeof z === 'string' && !/^general$/i.test(z.trim())
  && /[dmyhs]/i.test(z.replace(/"[^"]*"/g, '').replace(/\\./g, '').replace(/\[[^\]]*\]/g, '').replace(/_.|\*./g, ''));
/** Número de serie de Excel → fecha a la medianoche UTC de ese día (la hora, si la hay, se descarta). */
const fechaDeSerie = (n, base1904) => new Date(Date.UTC(1899, 11, 30) + (Math.floor(n) + (base1904 ? 1462 : 0)) * 86400000);

/** Las celdas de una hoja como lista de filas, desde A1 (valores ya calculados, no las fórmulas). */
export function grilla(ws, base1904 = false) {
  const celdas = [];
  let filas = 0, ancho = 0;
  for (const dir of Object.keys(ws || {})) {
    if (dir[0] === '!') continue;
    const c = ws[dir];
    if (!c || c.t === 'z' || c.v === undefined || c.v === null) continue;
    const { r, c: k } = XLSX.utils.decode_cell(dir);
    let v = c.t === 'e' ? String(c.w ?? '#ERROR') : c.v;
    if (c.t === 'n' && esFormatoFecha(c.z)) v = fechaDeSerie(c.v, base1904);
    else if (c.t === 'd' && c.v instanceof Date) v = new Date(Date.UTC(c.v.getFullYear(), c.v.getMonth(), c.v.getDate()));
    celdas.push([r, k, v]);
    if (r + 1 > filas) filas = r + 1;
    if (k + 1 > ancho) ancho = k + 1;
  }
  const g = Array.from({ length: filas }, () => new Array(ancho).fill(null));
  for (const [r, k, v] of celdas) g[r][k] = v;
  return g;
}
export const base1904De = (wb) => !!wb?.Workbook?.WBProps?.date1904;
export const cel = (g, fila, c) => (fila >= 1 && fila <= g.length && c >= 1 && c <= g[fila - 1].length ? g[fila - 1][c - 1] : null);
export const hojasDe = (wb, patron) => wb.SheetNames.filter(n => new RegExp(patron).test(normTxt(n)));
export const celdaRef = (ref) => String(ref ?? '').trim().match(/^([A-Za-z]+)(\d+)$/);
