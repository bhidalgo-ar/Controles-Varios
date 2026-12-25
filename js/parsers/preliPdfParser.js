// preliPdfParser.js — Lee los totales generales del PDF de la preliquidación de
// Meta4 (el reporte "SUELDOS Y JORNALES · CONTROL DE LIQUIDACIÓN").
//
// Lo usa el Paso 2 del Reporte Oxbow (COPETRO): en vez de tipear los tres
// totales de la preli, el analista sube el PDF y salen de ahí. Si el PDF no se
// puede leer, se tipean como antes.
//
// ── El PDF ───────────────────────────────────────────────────────────────────
// Hay dos variantes y las dos sirven:
//   - "Liquidacion TOTAL MM-AAAA.pdf": una página por empleado (con la línea
//     "Legajo: …") y al final las páginas de totales generales;
//   - "TOTALES MM-AAAA.pdf": sólo las páginas de totales generales.
// Cada página abre con "Mes y Año de Liquidación: Noviembre 2026" (otros
// clientes traen "Noviembre 26"; una quincena, "2da.Q.Septiembre 2026").
//
// Las páginas de empleado TAMBIÉN traen "Total Haberes:", "Total Descuentos:",
// "Total Netos:" y "Total Contribuciones:", con los importes de ese empleado.
// El bloque de totales generales está en la ÚLTIMA página que tiene los cuatro
// rótulos, y esa página no tiene ninguna línea "Legajo:": ése es el
// discriminador. Si la última página con los cuatro rótulos tiene "Legajo:", el
// PDF no trae la hoja de totales y se corta con error — nunca se toman los
// totales de un empleado como si fueran los de la nómina.
//
// ── Cómo llega el texto ──────────────────────────────────────────────────────
// pdf.js entrega pedazos de texto sueltos con su posición (x, y), y no en el
// orden en que se ven: un importe puede venir partido en dos ("102.413" y ",26",
// misma altura, el de los centavos antes en la lista), y un mismo pedazo puede
// venir repetido (Meta4 escribe el encabezado dos veces, uno encima del otro).
// Por eso primero se rearman los renglones —se agrupa por altura, se ordena de
// izquierda a derecha, se descartan los repetidos y se pegan los centavos— y
// recién ahí se buscan los rótulos.
//
// ── Controles antes de aceptar los totales ───────────────────────────────────
// Total Haberes − Total Descuentos tiene que dar Total Netos (al centavo). Si no
// da, algo se leyó mal y los totales no se usan. Un rótulo repetido con dos
// importes distintos en la hoja de totales también corta.
//
// La parte que lee (`extractPreliTotals`) es pura y se prueba con páginas
// inventadas; la que abre el archivo con pdf.js (`readPdfPages`, `leerPreliPdf`)
// recibe la librería ya cargada.

import { toNum } from '../utils/currency.js';
import { loadPdfJs } from '../utils/pdfjs.js';

/** Dos pedazos de texto están en el mismo renglón si su altura difiere hasta esto (en puntos). */
export const LINE_Y_TOLERANCE = 2;

/** Haberes − Descuentos tiene que dar Netos con hasta esta diferencia, en centavos (o sea, $ 0,01). */
export const NETOS_TOLERANCE_CENTAVOS = 1;

/** Los cuatro rótulos de la hoja de totales, en el orden en que se informan. */
export const ROTULOS_PRELI = [
  { id: 'haberes', label: 'Total Haberes:', re: 'Total\\s+Haberes\\s*:' },
  { id: 'descuentos', label: 'Total Descuentos:', re: 'Total\\s+Descuentos\\s*:' },
  { id: 'netos', label: 'Total Netos:', re: 'Total\\s+Netos\\s*:' },
  { id: 'contribuciones', label: 'Total Contribuciones:', re: 'Total\\s+Contribuciones\\s*:' },
];

// Un importe como lo imprime Meta4: punto de miles, coma decimal, dos
// decimales, signo menos opcional. Exigir esa forma exacta evita agarrar otro
// número que quede pegado en el mismo renglón.
const IMPORTE = '-?\\s?\\d{1,3}(?:\\.\\d{3})*,\\d{2}(?!\\d)';

const MESES = {
  enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8,
  septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12,
};
export const MES_NOMBRE = ['', 'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto',
  'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

const fmt = (n) => n.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const lista = (xs) => (xs.length <= 1 ? xs.join('')
  : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`);

// ── Renglones ────────────────────────────────────────────────────────────────

/**
 * Rearma los renglones de una página a partir de los pedazos de texto de
 * pdf.js: agrupa por altura (con `LINE_Y_TOLERANCE`), ordena de izquierda a
 * derecha, descarta los pedazos repetidos en la misma posición, pega con un
 * espacio y vuelve a unir los centavos que quedaron sueltos ("102.413 ,26" →
 * "102.413,26").
 *
 * @param {{str: string, x: number, y: number}[]} items
 * @returns {string[]} los renglones, de arriba hacia abajo
 */
export function linesFromItems(items) {
  const vistos = new Set();
  const limpios = [];
  for (const it of items || []) {
    const str = String(it?.str ?? '');
    if (!str.trim() || !Number.isFinite(it.x) || !Number.isFinite(it.y)) continue;
    const clave = `${str}|${Math.round(it.x)}|${Math.round(it.y)}`;
    if (vistos.has(clave)) continue;
    vistos.add(clave);
    limpios.push({ str, x: it.x, y: it.y });
  }
  // En un PDF la altura crece hacia arriba: de mayor a menor es de arriba hacia abajo.
  limpios.sort((a, b) => b.y - a.y || a.x - b.x);
  const renglones = [];
  for (const it of limpios) {
    const actual = renglones[renglones.length - 1];
    if (actual && Math.abs(actual.y - it.y) <= LINE_Y_TOLERANCE) actual.items.push(it);
    else renglones.push({ y: it.y, items: [it] });
  }
  return renglones.map(r => r.items
    .sort((a, b) => a.x - b.x)
    .map(it => it.str.trim())
    .join(' ')
    .replace(/\s+/g, ' ')
    .replace(/(\d) ,(\d{2})(?!\d)/g, '$1,$2'));
}

/** Los renglones de una página, venga con sus pedazos (`items`) o ya armada (`lines`). */
function lineasDe(page) {
  if (Array.isArray(page?.lines)) return page.lines.map(l => String(l ?? ''));
  return linesFromItems(page?.items);
}

// ── Período ──────────────────────────────────────────────────────────────────

/**
 * Lee el período del encabezado "Mes y Año de Liquidación: …".
 * "Noviembre 2026" → 11/2026; "Noviembre 26" → 11/2026; "2da.Q.Septiembre
 * 2026" → 09/2026 con `quincena: true`.
 *
 * @param {string[]} lines
 * @returns {{texto: string, mes: number, anio: number, iso: string, quincena: boolean}|null}
 */
export function parsePreliPeriod(lines) {
  for (const linea of lines || []) {
    const m = String(linea).match(/Mes\s+y\s+A(?:ñ|n)o\s+de\s+Liquidaci(?:ó|o)n\s*:\s*(.*)$/i);
    if (!m) continue;
    // Si el encabezado vino repetido en el mismo renglón, alcanza con el primero.
    const resto = m[1].replace(/Mes\s+y\s+A(?:ñ|n)o\s+de\s+Liquidaci(?:ó|o)n\s*:\s*/gi, '').trim();
    const nombres = Object.keys(MESES).join('|');
    const mm = resto.match(new RegExp(`(${nombres})\\s*(\\d{4}|\\d{2})(?!\\d)`, 'i'));
    if (!mm) return { texto: resto, mes: null, anio: null, iso: null, quincena: /\bQ\./i.test(resto) };
    const mes = MESES[mm[1].toLowerCase()];
    const anio = mm[2].length === 2 ? 2000 + Number(mm[2]) : Number(mm[2]);
    const antes = resto.slice(0, mm.index);
    return {
      texto: resto.slice(0, mm.index + mm[0].length).trim(),
      mes,
      anio,
      iso: `${anio}-${String(mes).padStart(2, '0')}`,
      quincena: /Q\./i.test(antes) || /quincena/i.test(antes),
    };
  }
  return null;
}

// ── Totales ──────────────────────────────────────────────────────────────────

/** Qué rótulos trae una página y con qué importes. */
function leerRotulos(lines) {
  const texto = lines.join('\n');
  const out = {};
  for (const r of ROTULOS_PRELI) {
    const re = new RegExp(`${r.re}\\s*(${IMPORTE})?`, 'gi');
    const valores = [];
    let sinImporte = 0;
    let m;
    while ((m = re.exec(texto)) !== null) {
      if (m[1]) valores.push(toNum(m[1].replace(/\s/g, '')));
      else sinImporte++;
    }
    out[r.id] = { aparece: valores.length + sinImporte > 0, valores, sinImporte };
  }
  return out;
}

const tieneLegajo = (lines) => lines.some(l => /\bLegajo\s*:/i.test(l));

/**
 * Saca los totales generales de las páginas de la preli.
 *
 * @param {Array<{items?: {str: string, x: number, y: number}[], lines?: string[]}>} pages
 *        en orden, la primera es la página 1
 * @returns {{
 *   totales: {haberes: number, descuentos: number, netos: number, contribuciones: number},
 *   pagina: number, paginas: number,
 *   periodo: ReturnType<typeof parsePreliPeriod>,
 *   avisos: string[],
 * } | { error: string, esperado: string, encontrado: string }}
 */
export function extractPreliTotals(pages) {
  const paginas = Array.isArray(pages) ? pages : [];
  const falla = (error, esperado, encontrado) => ({ error, esperado, encontrado });
  if (paginas.length === 0) {
    return falla('El PDF no tiene páginas.', 'la preliquidación de Meta4 en PDF', 'un archivo sin páginas');
  }
  const info = paginas.map((p, i) => {
    const lines = lineasDe(p);
    return { n: i + 1, lines, rotulos: leerRotulos(lines), legajo: tieneLegajo(lines) };
  });
  if (info.every(p => p.lines.length === 0)) {
    return falla('El PDF no trae texto que se pueda leer. Puede ser un escaneo o una imagen.',
      'la preli tal como la exporta Meta4, con el texto seleccionable',
      `${paginas.length} ${paginas.length === 1 ? 'página' : 'páginas'} sin texto`);
  }

  const completas = info.filter(p => ROTULOS_PRELI.every(r => p.rotulos[r.id].aparece));
  const esperadoHoja = `una hoja de totales con ${lista(ROTULOS_PRELI.map(r => `«${r.label}»`))}`;
  if (completas.length === 0) {
    const pareceMeta4 = info.some(p => p.lines.some(l => /CONTROL\s+DE\s+LIQUIDACI/i.test(l)));
    const mejor = [...info].sort((a, b) => cuantos(b) - cuantos(a) || b.n - a.n)[0];
    const hay = ROTULOS_PRELI.filter(r => mejor.rotulos[r.id].aparece).map(r => `«${r.label}»`);
    const encontrado = hay.length
      ? `la página que más trae es la ${mejor.n}, y sólo tiene ${lista(hay)}`
      : `ningún rótulo de totales en ${paginas.length === 1 ? 'la única página' : `las ${paginas.length} páginas`}`;
    return falla(
      pareceMeta4
        ? 'No se encontró la hoja de totales de la preli.'
        : 'Este PDF no parece la preliquidación de Meta4 (no trae el título «CONTROL DE LIQUIDACIÓN») y no tiene la hoja de totales.',
      esperadoHoja, encontrado);
  }

  const hoja = completas[completas.length - 1];
  if (hoja.legajo) {
    return falla('Este PDF parece ser de un solo empleado o no trae la hoja de totales: la última página con '
      + `los cuatro totales (la ${hoja.n}) es la de un legajo.`,
      `${esperadoHoja}, sin ninguna línea «Legajo:»`,
      `la página ${hoja.n} tiene los totales de un empleado`);
  }

  const totales = {};
  for (const r of ROTULOS_PRELI) {
    const x = hoja.rotulos[r.id];
    const distintos = [...new Set(x.valores.map(v => Math.round(v * 100)))];
    if (distintos.length === 0) {
      return falla(`En la hoja de totales (página ${hoja.n}) está «${r.label}» pero sin un importe al lado.`,
        `«${r.label}» seguido del importe, por ejemplo 1.234.567,89`,
        `«${r.label}» sin importe legible`);
    }
    if (distintos.length > 1) {
      return falla(`En la hoja de totales (página ${hoja.n}) «${r.label}» aparece con importes distintos: `
        + `${distintos.map(c => fmt(c / 100)).join(' y ')}. No se sabe cuál es el total.`,
        `un solo «${r.label}» en la hoja de totales`,
        `${distintos.length} importes distintos`);
    }
    totales[r.id] = distintos[0] / 100;
  }

  // En centavos enteros: con floats, 0,01 de diferencia puede dar 0,0100000001.
  const centavos = (n) => Math.round(n * 100);
  const netosCalc = (centavos(totales.haberes) - centavos(totales.descuentos)) / 100;
  if (Math.abs(centavos(netosCalc) - centavos(totales.netos)) > NETOS_TOLERANCE_CENTAVOS) {
    return falla('Los totales leídos no cierran entre sí, así que no se usan: Total Haberes − Total Descuentos '
      + `da ${fmt(netosCalc)} y el PDF dice Total Netos ${fmt(totales.netos)} `
      + `(diferencia ${fmt(netosCalc - totales.netos)}).`,
      'Total Haberes − Total Descuentos = Total Netos, al centavo',
      `${fmt(totales.haberes)} − ${fmt(totales.descuentos)} = ${fmt(netosCalc)}, contra ${fmt(totales.netos)}`);
  }

  const periodo = parsePreliPeriod(hoja.lines) || info.map(p => parsePreliPeriod(p.lines)).find(Boolean) || null;
  const avisos = [];
  if (!periodo || !periodo.iso) {
    avisos.push('No se pudo leer el período del PDF («Mes y Año de Liquidación»). Fijate que sea la preli del mes que controlás.');
  }
  if (periodo?.quincena) {
    avisos.push(`El PDF es de una quincena («${periodo.texto}»), no de la nómina del mes completo. `
      + 'El reporte Oxbow se cierra contra la preli completa del mes.');
  }
  return { totales, pagina: hoja.n, paginas: paginas.length, periodo, avisos };
}

function cuantos(p) {
  return ROTULOS_PRELI.filter(r => p.rotulos[r.id].aparece).length;
}

// ── Lectura con pdf.js ───────────────────────────────────────────────────────

/**
 * Dónde queda un texto si se lo mira derecho. El PDF apaisado escribe acostado sobre una hoja vertical: con las coordenadas
 * de la hoja, el importe quedaba en otro renglón que su rótulo. Manda la dirección del texto y no el giro que declara la página.
 */
function derecho([a, b, , , x, y]) {
  if (Math.abs(b) > Math.abs(a)) return b > 0 ? { x: y, y: -x } : { x: -y, y: x };
  return a < 0 ? { x: -x, y: -y } : { x, y };
}

/**
 * Abre el PDF con pdf.js y devuelve los pedazos de texto de cada página.
 *
 * @param {ArrayBuffer|Uint8Array} data
 * @param {object} pdfjsLib  el módulo de pdf.js ya cargado
 * @returns {Promise<Array<{items: {str: string, x: number, y: number}[]}>>}
 */
export async function readPdfPages(data, pdfjsLib) {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const doc = await pdfjsLib.getDocument({ data: bytes, isEvalSupported: false, verbosity: 0 }).promise;
  try {
    const pages = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const tc = await page.getTextContent();
      pages.push({
        items: tc.items
          .filter(it => typeof it.str === 'string' && Array.isArray(it.transform))
          .map(it => ({ str: it.str, ...derecho(it.transform) })),
      });
      page.cleanup();
    }
    return pages;
  } finally {
    await doc.destroy();
  }
}

/** Lo que pdf.js dice cuando no puede abrir el archivo, en criollo. */
function errorDeApertura(err) {
  const name = err?.name || '';
  if (name === 'PasswordException') {
    return { error: 'El PDF tiene contraseña y no se puede leer.', esperado: 'la preli sin contraseña',
      encontrado: 'un PDF protegido' };
  }
  if (name === 'InvalidPDFException' || name === 'FormatError') {
    return { error: 'El archivo no es un PDF válido o está dañado.', esperado: 'la preli de Meta4 en PDF',
      encontrado: 'un archivo que no se puede abrir como PDF' };
  }
  return { error: `No se pudo abrir el PDF: ${err?.message || 'error desconocido'}.`,
    esperado: 'la preli de Meta4 en PDF', encontrado: 'un PDF que no se pudo leer' };
}

/**
 * Lee los totales de la preli desde el archivo que subió el analista.
 * Nunca rechaza: si algo falla devuelve `{ error, esperado, encontrado }`.
 *
 * @param {File|Blob|{name?: string, arrayBuffer: () => Promise<ArrayBuffer>}} file
 * @param {{ loadLib?: () => Promise<object> }} [opts]  para los tests: pasar pdf.js de node_modules
 */
export async function leerPreliPdf(file, { loadLib = loadPdfJs } = {}) {
  const archivo = file?.name || 'el PDF';
  let lib;
  try {
    lib = await loadLib();
  } catch (err) {
    return { archivo, error: err?.message || 'No se pudo cargar el lector de PDF.',
      esperado: 'el lector de PDF cargado', encontrado: 'sin conexión al lector de PDF' };
  }
  let pages;
  try {
    pages = await readPdfPages(await file.arrayBuffer(), lib);
  } catch (err) {
    return { archivo, ...errorDeApertura(err) };
  }
  return { archivo, ...extractPreliTotals(pages) };
}
