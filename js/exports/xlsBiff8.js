// xlsBiff8.js — Escritor mínimo de Excel 97-2003 (.xls, BIFF8) con estilos
//
// Existe por la Planilla del Sindicato de Perfumistas (specs/planilla-sindicato-perfumistas-coty.md):
// el portal del sindicato sólo toma el .xls que armaba Meta4, con el encabezado en negrita y fondo
// amarillo. SheetJS escribe .xls pero sin estilos, y ExcelJS escribe estilos pero sólo .xlsx. Esto
// escribe el stream "Workbook" a mano y lo empaqueta con el contenedor OLE de SheetJS (`XLSX.CFB`).
//
// Acotado a lo que esa planilla usa, a propósito: varias hojas, celdas de texto, número y fecha, ancho
// de columna, fuente Arial 10 y cuatro estilos fijos. No escribe fórmulas, celdas combinadas ni
// colores fuera de la paleta por defecto de Excel. Si otro control lo necesita para algo más, se
// agrega acá con su test (tests/xlsBiff8.test.js), no se copia.
//
// Referencia del formato: [MS-XLS] (Microsoft) y la documentación de OpenOffice "Excel File Format".

/** Los estilos que entiende el escritor: cada uno es un registro XF fijo (ver `XF_CELDA`). */
export const ESTILOS_XLS = {
  general:    15,  // formato General
  importe:    16,  // #,##0.00
  fecha:      17,  // fecha corta (formato 14 de Excel, se muestra con la configuración regional)
  encabezado: 18,  // Arial negrita, fondo amarillo sólido
};

const COLOR_AMARILLO = 13;      // índice de la paleta por defecto de Excel = FFFF00
const FORMATO_GENERAL = 0;
const FORMATO_IMPORTE = 4;      // '#,##0.00', formato incorporado de Excel
const FORMATO_FECHA = 14;       // fecha corta, formato incorporado de Excel
const MAX_DATOS_REGISTRO = 8224; // tope de datos de un registro BIFF8 (CONTINUE para lo que sigue)
const MS_POR_DIA = 86400000;
const EPOCA_EXCEL = Date.UTC(1899, 11, 30); // día 0 del sistema 1900 (con el 29/2/1900 que no existió)

// ── Bytes ────────────────────────────────────────────────────────────────────

class Bytes {
  constructor() { this.partes = []; this.largo = 0; }
  u8(n)  { this.push([n & 0xFF]); return this; }
  u16(n) { this.push([n & 0xFF, (n >>> 8) & 0xFF]); return this; }
  u32(n) { this.push([n & 0xFF, (n >>> 8) & 0xFF, (n >>> 16) & 0xFF, (n >>> 24) & 0xFF]); return this; }
  f64(x) {
    const b = new Uint8Array(8);
    new DataView(b.buffer).setFloat64(0, x, true);
    this.push(b); return this;
  }
  push(arr) { const u = arr instanceof Uint8Array ? arr : Uint8Array.from(arr); this.partes.push(u); this.largo += u.length; return this; }
  bytes() {
    const out = new Uint8Array(this.largo);
    let o = 0;
    for (const p of this.partes) { out.set(p, o); o += p.length; }
    return out;
  }
}

/** Un registro BIFF: tipo, largo y datos. */
function registro(tipo, datos) {
  const d = datos instanceof Bytes ? datos.bytes() : datos;
  if (d.length > MAX_DATOS_REGISTRO) throw new Error(`Registro 0x${tipo.toString(16)} demasiado largo (${d.length} bytes).`);
  return new Bytes().u16(tipo).u16(d.length).push(d).bytes();
}

/** ¿El texto entra en Latin-1 (una letra = un byte)? Si no, va en UTF-16. */
const esLatin1 = (s) => [...s].every(ch => ch.codePointAt(0) <= 0xFF);

/** Los caracteres de un texto BIFF8: el byte de opciones seguido de las letras. */
function letrasConOpciones(s) {
  const b = new Bytes();
  if (esLatin1(s)) {
    b.u8(0);
    for (const ch of s) b.u8(ch.codePointAt(0));
  } else {
    b.u8(1);
    for (let i = 0; i < s.length; i++) b.u16(s.charCodeAt(i));
  }
  return b.bytes();
}

/** XLUnicodeString (largo de 16 bits): el que usan las celdas a través de la SST. */
const textoLargo16 = (s) => new Bytes().u16(s.length).push(letrasConOpciones(s)).bytes();
/** ShortXLUnicodeString (largo de 8 bits): nombres de fuente y de hoja. */
function textoLargo8(s) {
  if (s.length > 255) throw new Error(`Texto demasiado largo para un nombre (${s.length} letras).`);
  return new Bytes().u8(s.length).push(letrasConOpciones(s)).bytes();
}

// ── Registros del libro ──────────────────────────────────────────────────────

const BOF_LIBRO = 0x0005;
const BOF_HOJA = 0x0010;
const bof = (dt) => registro(0x0809, new Bytes().u16(0x0600).u16(dt).u16(0x0DBB).u16(0x07CC).u32(0).u32(0x06));
const eof = () => registro(0x000A, new Uint8Array(0));

function fuente({ negrita = false } = {}) {
  return registro(0x0031, new Bytes()
    .u16(200)                     // 10 pt, en veinteavos de punto
    .u16(negrita ? 0x0001 : 0)    // bit 0: negrita para lectores viejos (Excel usa el peso de abajo)
    .u16(0x7FFF)                  // color automático
    .u16(negrita ? 700 : 400)
    .u16(0)                       // ni superíndice ni subíndice
    .u8(0).u8(0).u8(0).u8(0)      // sin subrayado, familia, juego de caracteres, reservado
    .push(textoLargo8('Arial')));
}

/**
 * Un registro XF (formato de celda o de estilo), BIFF8, 20 bytes.
 * @param {{ fuente?: number, formato?: number, esEstilo?: boolean, relleno?: number|null }} op
 */
function xf({ fuente: ifnt = 0, formato = FORMATO_GENERAL, esEstilo = false, relleno = null }) {
  // Opciones: bloqueada, y en los de estilo el bit 2 más el padre 0xFFF; los de celda cuelgan del XF 0.
  const opciones = esEstilo ? (0x0001 | 0x0004 | 0xFFF0) : 0x0001;
  // Atributos propios (bits 2..7: formato, fuente, alineación, bordes, fondo, protección). En un XF de
  // celda, el bit prendido dice "este atributo es mío y no del estilo".
  let usados = 0;
  if (!esEstilo) {
    if (formato !== FORMATO_GENERAL) usados |= 0x04;
    if (ifnt !== 0) usados |= 0x08;
    if (relleno !== null) usados |= 0x40;
  }
  const patron = relleno !== null ? 1 : 0;           // 1 = relleno sólido
  const colorFrente = relleno !== null ? relleno : 0x40;
  const colorFondo = 0x41;
  return registro(0x00E0, new Bytes()
    .u16(ifnt)
    .u16(formato)
    .u16(opciones)
    .u8(0x20)                     // alineación: general, abajo
    .u8(0)                        // sin rotación
    .u8(0)                        // sin sangría
    .u8(usados)
    .u32(0)                       // sin bordes
    .u32(patron << 26)            // colores de borde en 0, patrón de relleno en los bits 26..31
    .u16((colorFrente & 0x7F) | ((colorFondo & 0x7F) << 7)));
}

// Los 15 XF de estilo que Excel espera (0..14) y después los de celda, en el orden de ESTILOS_XLS.
const XF_ESTILO = () => Array.from({ length: 15 }, () => xf({ esEstilo: true }));
const XF_CELDA = () => [
  xf({}),                                                   // 15 general
  xf({ formato: FORMATO_IMPORTE }),                         // 16 importe
  xf({ formato: FORMATO_FECHA }),                           // 17 fecha
  xf({ fuente: 5, relleno: COLOR_AMARILLO }),               // 18 encabezado (fuente 5 = la negrita)
];

// ── La tabla de textos compartidos (SST) ─────────────────────────────────────

/**
 * Arma SST + EXTSST. `posicionSst` es dónde empieza el registro SST dentro del stream: EXTSST guarda
 * posiciones absolutas para que Excel salte rápido a un texto.
 */
function armarSst(textos, totalReferencias, posicionSst) {
  const encabezado = new Bytes().u32(totalReferencias).u32(textos.length).bytes();
  const registros = [];
  let actual = [encabezado];
  let largoActual = encabezado.length;
  let tipoActual = 0x00FC;
  let posRegistro = posicionSst;          // posición absoluta del registro en armado
  const cubos = [];                        // EXTSST: un apunte cada 8 textos
  const POR_CUBO = 8;

  const cerrar = () => {
    const d = new Uint8Array(largoActual);
    let o = 0;
    for (const p of actual) { d.set(p, o); o += p.length; }
    const r = registro(tipoActual, d);
    registros.push(r);
    posRegistro += r.length;
  };

  textos.forEach((t, i) => {
    const b = textoLargo16(t);
    if (largoActual + b.length > MAX_DATOS_REGISTRO) {
      // Los textos de esta planilla son cortos: se corta siempre entre un texto y el siguiente.
      if (b.length > MAX_DATOS_REGISTRO) throw new Error('Un texto de la planilla es demasiado largo para el .xls.');
      cerrar();
      actual = []; largoActual = 0; tipoActual = 0x003C; // CONTINUE
    }
    if (i % POR_CUBO === 0) {
      const offsetEnRegistro = 4 + largoActual;          // 4 = tipo + largo del registro
      cubos.push({ ib: posRegistro + offsetEnRegistro, cb: offsetEnRegistro });
    }
    actual.push(b);
    largoActual += b.length;
  });
  cerrar();

  const ext = new Bytes().u16(POR_CUBO);
  for (const c of cubos) ext.u32(c.ib).u16(c.cb).u16(0);
  registros.push(registro(0x00FF, ext));
  return registros;
}

// ── Celdas ──────────────────────────────────────────────────────────────────

/** Días desde la época de Excel (sistema 1900). Acepta Date o 'YYYY-MM-DD'. */
export function aSerialExcel(fecha) {
  const d = fecha instanceof Date ? fecha : new Date(`${fecha}T00:00:00.000Z`);
  const ms = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  if (Number.isNaN(ms)) throw new Error(`Fecha ilegible para el .xls: "${fecha}".`);
  return Math.round((ms - EPOCA_EXCEL) / MS_POR_DIA);
}

function registrosDeHoja(hoja, indiceDeTexto) {
  const filas = hoja.filas || [];
  const nCols = Math.max(0, ...filas.map(f => f.length));
  const out = [];

  out.push(bof(BOF_HOJA));
  out.push(registro(0x0200, new Bytes().u32(0).u32(filas.length).u16(0).u16(nCols).u16(0)));  // DIMENSIONS
  (hoja.anchos || []).forEach((ancho, col) => {
    if (!ancho) return;
    out.push(registro(0x007D, new Bytes().u16(col).u16(col)
      .u16(Math.round(ancho * 256)).u16(ESTILOS_XLS.general).u16(0).u16(0)));               // COLINFO
  });

  filas.forEach((fila, r) => {
    fila.forEach((celda, c) => {
      if (celda === null || celda === undefined) return;
      const ixfe = ESTILOS_XLS[celda.estilo || 'general'];
      if (ixfe === undefined) throw new Error(`Estilo de celda desconocido: "${celda.estilo}".`);
      const base = new Bytes().u16(r).u16(c).u16(ixfe);
      if (celda.v === null || celda.v === undefined || celda.v === '') {
        out.push(registro(0x0201, base));                                                   // BLANK
      } else if (celda.t === 's') {
        out.push(registro(0x00FD, base.u32(indiceDeTexto(String(celda.v)))));             // LABELSST
      } else if (celda.t === 'n') {
        if (typeof celda.v !== 'number' || !Number.isFinite(celda.v)) {
          throw new Error(`Valor no numérico en una celda de número (fila ${r + 1}, columna ${c + 1}).`);
        }
        out.push(registro(0x0203, base.f64(celda.v)));                                      // NUMBER
      } else if (celda.t === 'd') {
        out.push(registro(0x0203, base.f64(aSerialExcel(celda.v))));
      } else {
        throw new Error(`Tipo de celda desconocido: "${celda.t}".`);
      }
    });
  });

  out.push(registro(0x023E, new Bytes()                                                      // WINDOW2
    .u16(hoja.seleccionada ? 0x06B6 : 0x00B6).u16(0).u16(0).u32(0x40).u16(0).u16(0).u32(0)));
  out.push(eof());
  return out;
}

const largoTotal = (lista) => lista.reduce((s, b) => s + b.length, 0);

// ── El libro ────────────────────────────────────────────────────────────────

/**
 * Arma el stream "Workbook" de un .xls BIFF8.
 *
 * @param {{ hojas: { nombre: string, filas: ({v:any,t:'s'|'n'|'d',estilo?:string}|null)[][],
 *                    anchos?: number[] }[] }} libro
 *   `anchos` en caracteres, por columna. La primera hoja queda seleccionada.
 * @returns {Uint8Array}
 */
export function armarStreamBiff8(libro) {
  const hojas = libro.hojas || [];
  if (hojas.length === 0) throw new Error('El libro no tiene hojas.');

  // Textos compartidos: uno por texto distinto, en orden de aparición.
  const indice = new Map();
  const textos = [];
  let referencias = 0;
  for (const h of hojas) for (const f of h.filas || []) for (const c of f) {
    if (c && c.t === 's' && c.v !== null && c.v !== undefined && c.v !== '') {
      referencias++;
      const s = String(c.v);
      if (!indice.has(s)) { indice.set(s, textos.length); textos.push(s); }
    }
  }
  const indiceDeTexto = (s) => indice.get(s);

  const sustreams = hojas.map((h, i) => registrosDeHoja({ ...h, seleccionada: i === 0 }, indiceDeTexto));

  // Globales, primero sin las hojas (BOUNDSHEET necesita saber dónde empieza cada una).
  const antesDeHojas = [
    bof(BOF_LIBRO),
    registro(0x00E1, new Bytes().u16(1200)),                                   // INTERFACEHDR (UTF-16)
    registro(0x00E2, new Uint8Array(0)),                                       // INTERFACEEND
    registro(0x0042, new Bytes().u16(1200)),                                   // CODEPAGE
    registro(0x003D, new Bytes().u16(0).u16(0).u16(0x4000).u16(0x2000)       // WINDOW1
      .u16(0x0038).u16(0).u16(0).u16(1).u16(0x0258)),
    registro(0x0022, new Bytes().u16(0)),                                      // DATEMODE: sistema 1900
    // Fuentes 0..3 normales y la 5 negrita (el índice 4 no existe en BIFF).
    fuente(), fuente(), fuente(), fuente(), fuente({ negrita: true }),
    ...XF_ESTILO(),
    ...XF_CELDA(),
    registro(0x0293, new Bytes().u16(0x8000).u8(0).u8(0xFF)),                 // STYLE "Normal"
  ];
  const nombres = hojas.map(h => textoLargo8(String(h.nombre).slice(0, 31)));
  const largoBoundsheets = nombres.reduce((s, n) => s + 4 + 6 + n.length, 0);
  const posicionSst = largoTotal(antesDeHojas) + largoBoundsheets;
  const sst = armarSst(textos, referencias, posicionSst);
  const finGlobales = posicionSst + largoTotal(sst) + 4;                        // + EOF

  const boundsheets = [];
  let pos = finGlobales;
  hojas.forEach((h, i) => {
    boundsheets.push(registro(0x0085, new Bytes().u32(pos).u16(0).push(nombres[i])));
    pos += largoTotal(sustreams[i]);
  });

  const todo = [...antesDeHojas, ...boundsheets, ...sst, eof(), ...sustreams.flat()];
  const stream = new Uint8Array(largoTotal(todo));
  let o = 0;
  for (const b of todo) { stream.set(b, o); o += b.length; }
  // Excel espera el stream Workbook en el área común del contenedor (4096 bytes o más): se completa con ceros.
  if (stream.length < 4096) {
    const relleno = new Uint8Array(4096);
    relleno.set(stream);
    return relleno;
  }
  return stream;
}

/**
 * El .xls completo: el stream "Workbook" dentro del contenedor OLE.
 * @param {object} XLSX - SheetJS (por la parte CFB)
 * @param {object} libro - ver `armarStreamBiff8`
 * @returns {Uint8Array}
 */
export function armarXlsBiff8(XLSX, libro) {
  const CFB = XLSX?.CFB;
  if (!CFB?.utils?.cfb_new) throw new Error('No está disponible el escritor de contenedores de SheetJS (XLSX.CFB).');
  const cfb = CFB.utils.cfb_new();
  CFB.utils.cfb_add(cfb, 'Workbook', armarStreamBiff8(libro));
  const salida = CFB.write(cfb, { type: 'array' });
  return salida instanceof Uint8Array ? salida : Uint8Array.from(salida);
}
