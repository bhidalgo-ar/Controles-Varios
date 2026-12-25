// tabuladoControl.js — Parser del Tabulado estandarizado para el contexto de Controles
//
// A diferencia del parser de Nómina Maestra (que extrae conceptos monetarios),
// este parser extrae solo las columnas de dimensión del empleado:
//   EMPLEADO, APELLIDO Y NOMBRE, PUESTO, ID_CENTRO_COSTO, CENTRO_COSTO, DEPTO(UNIDAD), CUIL
//
/* global XLSX */
import { detectHeaders as detectHeadersXlsx } from './nominaMaestra.js';
import {
  isHtmlTabulado,
  parseHtmlTabulado,
  htmlTabuladoToObjects,
  extraerMetadata,
  clavesUnicas,
  periodoDeLasLiquidaciones,
} from './tabuladoHtml.js';
import { leerLibro } from '../utils/leerExcel.js';
import { filasPorTitulo, filasConLegajo, esTextoDeTotal, textoFilasSinLeer } from './filasPorTitulo.js';
import { sheetWarnings, firstColumn, errorCells } from './leerHoja.js';
import { columnasDeImporte } from './cantidadEImporte.js';

// Columnas estándar del Tabulado (nombre exacto → clave de mapping).
// Cada clave admite varios nombres posibles: el Tabulado de Meta4 los trae en
// mayúsculas con guión bajo, y el de los sistemas que exportan HTML (OPmobility)
// los trae en formato título ("Legajo", "Apellido y Nombre").
const TAB_STD_COLS = {
  empleadoColumn:       ['EMPLEADO', 'LEGAJO', 'ID_EMPLEADO'],
  // 'APPELIDO' con doble P es literal del export Meta4 de Finadiet y POF — el
  // typo viene del sistema y matchearlo es más barato que explicárselo al
  // analista cada mes. No "corregirlo".
  apellidoNombreColumn: ['APELLIDO Y NOMBRE', 'APPELIDO Y NOMBRE'],
  puestoColumn:         ['PUESTO'],
  idCCColumn:           ['ID_CENTRO_COSTO'],
  ccColumn:             ['CENTRO_COSTO'],
  deptoColumn:          ['DEPTO(UNIDAD)'],
  cuilColumn:           ['CUIL'],
};

const TAB_REQUIRED_KEYS = ['empleadoColumn'];

// ── Tabulado exportado como Excel real, con preámbulo ────────────────────────
//
// El mismo Tabulado que OPmobility exporta como HTML puede llegar como .xlsx:
// alcanza con que alguien lo abra en Excel y lo guarde. Ahí el archivo deja de
// tener el preámbulo en un <span> y pasa a tenerlo en celdas, con esta forma:
//
//   fila 0   "EA: … | Periodo: 03/2025 … | Tipo: 2da Quincena c/ sobregiro | …"
//   fila 1   TOTAL GENERAL …
//   fila 2   Legajo | Apellido y Nombre | CUIL | … | 2517 - Premio de progreso | …
//   fila 3   (vacío) | … | Imp | Imp | …
//   fila 4+  datos
//
// `sheet_to_json` usa la primera fila como encabezados, así que sin esto el
// archivo entra y mapea cualquier cosa — el "encabezado" pasa a ser el texto
// del preámbulo. El camino nuevo se activa SOLO cuando la primera fila no
// parece de encabezados, así los otros 11 controles (Excel normal, encabezados
// en la fila 1) siguen por la rama de siempre.

const TAB_PRIMERA_COLUMNA = /^(legajo|empleado|id_empleado)$/i;

// Hasta dónde buscar la fila de encabezados. El preámbulo real son 2 filas;
// el margen cubre variantes sin obligar a recorrer un archivo entero.
const MAX_FILAS_PREAMBULO = 10;

const abrirLibro = arrayBuffer => leerLibro(arrayBuffer, { type: 'array', cellDates: false });
const primeraHoja = workbook => workbook.Sheets[workbook.SheetNames[0]];

/** Filas crudas de la hoja como array de arrays. Números como números (ver `toNum` del control). */
function filasDeHoja(sheet) {
  return XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null });
}

/** Índice de la fila de encabezados. 0 = la primera fila ya lo es (caso normal). */
function ubicarFilaEncabezados(aoa) {
  const limite = Math.min(aoa.length, MAX_FILAS_PREAMBULO);
  for (let i = 0; i < limite; i++) {
    const primera = aoa[i]?.[0];
    if (primera != null && TAB_PRIMERA_COLUMNA.test(String(primera).trim())) return i;
  }
  return 0;
}

/**
 * Abre un Tabulado en Excel y ubica los títulos. Si trae Cantidad e Importe por concepto (Axton), la hoja que
 * devuelve tiene sólo los importes: desde ahí se lee como el de una sola columna.
 */
function abrirTabulado(arrayBuffer, mapping = {}) {
  const workbook = abrirLibro(arrayBuffer);
  const original = primeraHoja(workbook);
  const headerRowIdx = ubicarFilaEncabezados(filasDeHoja(original));
  const datosDelEmpleado = new Set(Object.keys(TAB_STD_COLS).map(k => mapping[k]?.trim()));
  const sheet = conErroresEscritos(original, (titulo, c) =>
    !datosDelEmpleado.has(titulo) && esColumnaDeImporte(original, titulo, c, headerRowIdx), headerRowIdx);
  const aoa = filasDeHoja(sheet);
  const titulos = aoa[headerRowIdx] || [];
  const { columnas, avisos } = columnasDeImporte({
    titulos,
    debajo: aoa[headerRowIdx + 1] || [],
    datos: aoa.slice(headerRowIdx + 1),
    primeraCol: firstColumn(sheet),
  });
  const base = { headerRowIdx, warnings: [...sheetWarnings(workbook), ...avisos] };
  if (columnas.length === titulos.length) return { ...base, sheet, aoa, sinCantidades: false };

  const recortada = hojaConColumnas(sheet, columnas, headerRowIdx);
  return { ...base, sheet: recortada, aoa: filasDeHoja(recortada), sinCantidades: true };
}

/**
 * ¿La columna trae importes? El Tabulado no dice cuáles son: lo son las que tienen código de concepto en el título, y
 * las que traen sobre todo números que no son fechas ("NETO", "Bruto").
 */
function esColumnaDeImporte(sheet, titulo, c, headerRow) {
  if (/^\d+\s*(?:[-_]|$)/.test(titulo)) return true;
  const { s, e } = XLSX.utils.decode_range(sheet['!ref']);
  let numeros = 0, textos = 0;
  for (let r = s.r + headerRow + 1; r <= e.r; r++) {
    const celda = sheet[XLSX.utils.encode_cell({ r, c })];
    if (!celda || celda.t === 'e' || celda.v === '' || celda.v == null) continue;
    if (celda.t === 'n' && !/\d[/-]\d/.test(celda.w ?? '')) numeros++;
    else textos++;
  }
  return numeros > 0 && numeros >= textos;
}

/** La misma hoja con las columnas elegidas, una al lado de la otra. Las filas quedan donde estaban. */
function hojaConColumnas(sheet, columnas, headerRowIdx) {
  const { s, e } = XLSX.utils.decode_range(sheet['!ref']);
  const nueva = { '!ref': XLSX.utils.encode_range({ s, e: { r: e.r, c: s.c + columnas.length - 1 } }) };
  columnas.forEach(({ col, colTitulo }, i) => {
    for (let r = s.r; r <= e.r; r++) {
      const c = r === s.r + headerRowIdx ? colTitulo : col;
      const celda = sheet[XLSX.utils.encode_cell({ r, c: s.c + c })];
      if (celda) nueva[XLSX.utils.encode_cell({ r, c: s.c + i })] = celda;
    }
  });
  return nueva;
}

const esTotalGeneral = fila => /TOTAL\s+GENERAL/i.test(String(fila?.[0] ?? ''));

/** ¿Es la fila de "Imp" que va debajo de los encabezados? Sin legajo y con texto repetido. */
const esFilaImp = fila => (fila?.[0] == null || String(fila[0]).trim() === '')
  && fila.some(c => c != null && String(c).trim() !== '');

/**
 * Lee un Tabulado en Excel con preámbulo: encabezados, filas de datos, la fila
 * TOTAL GENERAL y la metadata del propio archivo.
 */
function leerTabuladoConPreambulo(aoa, headerRowIdx) {
  const headers = (aoa[headerRowIdx] || []).map(h => (h !== null && h !== undefined ? String(h).trim() : ''));

  const rows = [];
  for (let i = headerRowIdx + 1; i < aoa.length; i++) {
    const fila = aoa[i];
    if (!fila || esTotalGeneral(fila) || esFilaImp(fila)) continue;
    const legajo = String(fila[0] ?? '').trim();
    if (legajo === '' || legajo === headers[0] || esTextoDeTotal(legajo)) continue;
    rows.push(fila);
  }

  // El preámbulo entero (todo lo que está antes de los encabezados) se le pasa
  // a `extraerMetadata`, que ya sabe leer "EA: … | Periodo: … | Tipo: …".
  const preambulo = aoa.slice(0, headerRowIdx)
    .flat()
    .filter(c => c !== null && c !== undefined)
    .join(' | ');

  return {
    headers,
    rows,
    // A diferencia del HTML, acá Excel ya expandió el colspan=3 de la primera
    // celda en celdas reales, así que los índices NO están corridos.
    totalRow: aoa.find(esTotalGeneral) || null,
    totalRowOffset: 0,
    meta: extraerMetadata(preambulo),
  };
}

/**
 * Devuelve los encabezados del Tabulado, sea un Excel real o HTML disfrazado
 * de .xls (ver `tabuladoHtml.js`).
 *
 * @param {ArrayBuffer} arrayBuffer
 * @returns {{ headers: string[], preview: any[][] }}
 */
export function detectHeaders(arrayBuffer) {
  if (isHtmlTabulado(arrayBuffer)) {
    const { headers, rows } = parseHtmlTabulado(arrayBuffer);
    return { headers, preview: rows.slice(0, 3) };
  }

  const { aoa, headerRowIdx, sinCantidades } = abrirTabulado(arrayBuffer);
  if (headerRowIdx === 0 && !sinCantidades) return detectHeadersXlsx(arrayBuffer);

  const { headers, rows } = leerTabuladoConPreambulo(aoa, headerRowIdx);
  return { headers, preview: rows.slice(0, 3) };
}

/**
 * Intenta detectar automáticamente el mapping a partir de los encabezados.
 * Retorna el mapping si la columna de empleado se encontró, null si no.
 *
 * @param {string[]} headers
 * @returns {object|null}
 */
export function autoDetectTabMapping(headers) {
  const mapping = {};
  for (const [key, nombres] of Object.entries(TAB_STD_COLS)) {
    for (const colName of nombres) {
      const idx = headers.findIndex(h =>
        h === colName || String(h).trim().toLowerCase() === colName.toLowerCase()
      );
      if (idx >= 0) { mapping[key] = headers[idx]; break; }
    }
  }
  const allRequired = TAB_REQUIRED_KEYS.every(k => mapping[k]);
  return allRequired ? mapping : null;
}

/**
 * Con más de una columna que puede ser el legajo («EMPLEADO» y «ID_EMPLEADO»: una suele ser el nombre), la primera se
 * muestra antes de usarla (D-165): Generar Reporte salía con el nombre en lugar del legajo.
 */
export function dudosasTabulado(headers, mapping) {
  const nombres = TAB_STD_COLS.empleadoColumn;
  const cuantas = headers.filter(h => nombres.includes(String(h ?? '').trim().toUpperCase())).length;
  return cuantas > 1 && mapping?.empleadoColumn ? ['empleadoColumn'] : [];
}

/**
 * Parsea el Tabulado y retorna las columnas de dimensión de empleado.
 * No extrae conceptos monetarios.
 *
 * @param {ArrayBuffer} arrayBuffer
 * @param {object} mapping - { empleadoColumn, apellidoNombreColumn?, puestoColumn?, ... }
 * @returns {{ parsedRows: object[], parseMetadata: object }}
 */
export function parseTabuladoControl(arrayBuffer, mapping) {
  const leido = leerTabulado(arrayBuffer, mapping);
  // Sin el preámbulo, el mes lo dice la columna de la liquidación: sin él no se avisa que el archivo es de otro mes, y
  // Variaciones no puede ordenar los dos por fecha.
  if (!leido.parseMetadata.period) {
    const col = Object.keys(leido.parsedRows[0] || {}).find(h => /^liquidaci[oó]n$/i.test(String(h).trim()));
    const period = col ? periodoDeLasLiquidaciones(new Set(leido.parsedRows.map(r => r[col]))) : null;
    if (period) leido.parseMetadata.period = period;
  }
  return leido;
}

function leerTabulado(arrayBuffer, mapping) {
  if (isHtmlTabulado(arrayBuffer)) return parseTabuladoControlHtml(arrayBuffer, mapping);

  const { sheet, aoa, headerRowIdx, sinCantidades, warnings: deLaHoja } = abrirTabulado(arrayBuffer, mapping);
  if (headerRowIdx > 0) return parseTabuladoControlXlsxConPreambulo(sheet, aoa, headerRowIdx, mapping, deLaHoja);

  // La primera fila son las claves de los objetos
  const { rows: rawRows, warnings } = filasPorTitulo(sheet, mapping);
  warnings.push(...deLaHoja);

  const empCol = mapping.empleadoColumn?.trim();
  if (!empCol) throw new Error('No se configuró la columna de Empleado.');

  // IDs como "0870" pueden venir como número 870 con formato "0000". Recuperamos
  // el texto formateado de Excel para preservar los ceros a la izquierda.
  preserveFormattedTextColumn(sheet, rawRows, empCol, { soloCeros: true });

  // Solo incluir filas que tengan un ID de empleado válido
  const parsedRows = filasConLegajo(rawRows, empCol);

  // El de Axton con Cantidad e Importe también trae su TOTAL GENERAL, aunque los títulos estén en la primera fila.
  const totalRow = (sinCantidades && aoa.find(esTotalGeneral)) || null;

  return {
    parsedRows,
    parseMetadata: {
      totalRows: parsedRows.length,
      parsedAt:  new Date().toISOString(),
      ...(totalRow ? { totalRow, totalRowOffset: 0, headers: aoa[0].map(h => String(h ?? '').trim()) } : {}),
      ...(warnings.length ? { warnings } : {}),
    },
  };
}

/**
 * Rama del Tabulado en Excel real con preámbulo (ver el bloque de arriba).
 * Devuelve la misma forma que las otras dos ramas, con la metadata que el
 * archivo trae en sus primeras filas.
 */
function parseTabuladoControlXlsxConPreambulo(sheet, aoa, headerRowIdx, mapping, warnings = []) {
  const empCol = mapping.empleadoColumn;
  if (!empCol) throw new Error('No se configuró la columna de Empleado.');

  const parsed = leerTabuladoConPreambulo(aoa, headerRowIdx);
  const claves = clavesUnicas(parsed.headers);

  const parsedRows = parsed.rows.map(fila => {
    const obj = {};
    claves.forEach((clave, i) => {
      const v = fila[i];
      obj[clave] = v === undefined || v === '' ? null : v;
    });
    return obj;
  }).filter(row => {
    const emp = row[empCol];
    return emp !== null && emp !== undefined && String(emp).trim() !== '';
  });

  if (parsedRows.length === 0) {
    throw new Error('El archivo está vacío o no tiene filas de datos.');
  }
  preserveFormattedTextColumn(sheet, parsedRows, empCol, { headerRow: headerRowIdx, soloCeros: true });

  return {
    parsedRows,
    parseMetadata: {
      totalRows: parsedRows.length,
      parsedAt:  new Date().toISOString(),
      format:    'xlsx-preambulo',
      empresa:   parsed.meta.empresa,
      period:    parsed.meta.period,
      periodTo:  parsed.meta.periodTo,
      quincena:  parsed.meta.quincena,
      tipoLiquidacion: parsed.meta.tipoLiquidacion,
      liquidacion:     parsed.meta.liquidacion,
      totalRow:        parsed.totalRow,
      totalRowOffset:  parsed.totalRowOffset,
      headers:         parsed.headers,
      ...(warnings.length ? { warnings } : {}),
    },
  };
}

/**
 * Rama del Tabulado que llega como HTML disfrazado de .xls.
 * Devuelve la misma forma que la rama de Excel, más la metadata que el propio
 * archivo trae en su encabezado (razón social, período y quincena) — la usa el
 * control de Variaciones para saber a qué período corresponde el archivo.
 */
function parseTabuladoControlHtml(arrayBuffer, mapping) {
  const parsed = parseHtmlTabulado(arrayBuffer);
  const warnings = [...parsed.avisos, ...(parsed.filasSinLeer.length ? [textoFilasSinLeer(parsed.filasSinLeer)] : [])];
  const empCol = mapping.empleadoColumn;
  if (!empCol) throw new Error('No se configuró la columna de Empleado.');

  const rows = htmlTabuladoToObjects(parsed);
  const parsedRows = rows.filter(row => {
    const emp = row[empCol];
    return emp !== null && emp !== undefined && String(emp).trim() !== '';
  });

  if (parsedRows.length === 0) {
    throw new Error('El archivo está vacío o no tiene filas de datos.');
  }

  return {
    parsedRows,
    parseMetadata: {
      totalRows: parsedRows.length,
      parsedAt:  new Date().toISOString(),
      format:    'html',
      empresa:   parsed.meta.empresa,
      period:    parsed.meta.period,
      periodTo:  parsed.meta.periodTo,
      quincena:  parsed.meta.quincena,
      tipoLiquidacion: parsed.meta.tipoLiquidacion,
      liquidacion:     parsed.meta.liquidacion,
      totalRow:        parsed.totalRow,
      totalRowOffset:  parsed.totalRowOffset,
      headers:         parsed.headers,
      ...(warnings.length ? { warnings } : {}),
    },
  };
}

/**
 * La hoja con el error de Excel escrito como texto ("#N/A") en las columnas de importe. `sheet_to_json` lo entrega como
 * celda vacía, y ahí el control sumaba lo demás como si no faltara nada. En las otras columnas sigue vacío: un "#N/A"
 * no es un legajo ni un centro de costo.
 *
 * @param {object} sheet
 * @param {(titulo: string, col: number) => boolean} esDeImporte
 * @param {number} [headerRow] fila de los títulos dentro de la hoja (default: la primera)
 * @returns {object} la misma hoja si no hay ninguno; si no, una copia
 */
export function conErroresEscritos(sheet, esDeImporte, headerRow = 0) {
  const errores = errorCells(sheet);
  if (errores.length === 0) return sheet;
  const titulos = XLSX.utils.decode_range(sheet['!ref']).s.r + headerRow;
  const elegida = new Map();
  const esElegida = c => {
    if (!elegida.has(c)) elegida.set(c, esDeImporte(String(sheet[XLSX.utils.encode_cell({ r: titulos, c })]?.v ?? '').trim(), c));
    return elegida.get(c);
  };
  const nuevas = errores.filter(e => e.row - 1 > titulos && esElegida(e.col - 1));
  return { ...sheet, ...Object.fromEntries(nuevas.map(e => [e.ref, { t: 's', v: e.value, w: e.value }])) };
}

/**
 * El criterio de `conErroresEscritos` para un reporte: son de importe todas las columnas que eligió el analista, menos
 * las que identifican la fila.
 */
export function columnasDeImporteDe(mapping, identifican) {
  const elegidas = new Set(Object.entries(mapping || {})
    .filter(([k, v]) => typeof v === 'string' && !identifican.includes(k)).map(([, v]) => v.trim()));
  return titulo => elegidas.has(titulo);
}

/**
 * Recupera el texto formateado de Excel (cell.w) para la columna del legajo.
 * Útil cuando el ID está guardado como número (870) pero formateado con ceros
 * a la izquierda ("0000" → "0870"). Sin este paso, sheet_to_json devuelve 870
 * y se pierde el cero adelante, que con la clave «Tal cual viene en el archivo»
 * es parte del legajo. La usan los dos lados del cruce —el Tabulado y los
 * reportes—: si uno solo conserva el cero, no coincide nadie.
 *
 * @param {object} sheet
 * @param {object[]} rawRows   filas ya leídas; se corrigen en el lugar
 * @param {string} columnName
 * @param {object} [opts]
 * @param {number} [opts.headerRow] fila de los títulos dentro de la hoja (default: la primera)
 * @param {boolean} [opts.soloCeros=false] tomar el texto sólo si agrega ceros adelante, y no un
 *   prefijo u otro adorno del formato
 * @param {number} [opts.col] la columna, si no tiene título por el que buscarla
 */
export function preserveFormattedTextColumn(sheet, rawRows, columnName, { headerRow, soloCeros = false, col = -1 } = {}) {
  if (!columnName || !sheet['!ref']) return;
  const range = XLSX.utils.decode_range(sheet['!ref']);
  const titulos = range.s.r + (headerRow ?? 0);

  let colIdx = col;
  for (let c = range.s.c; colIdx < 0 && c <= range.e.c; c++) {
    const headerCell = sheet[XLSX.utils.encode_cell({ r: titulos, c })];
    if (headerCell && String(headerCell.v).trim() === columnName) {
      colIdx = c;
      break;
    }
  }
  if (colIdx < 0) return;

  // Con separador de miles o decimales ("1,234") el formato no es parte del legajo: queda el número.
  const sirve = soloCeros ? w => /^0\d+$/.test(w) : w => !/[.,\s]/.test(w);

  const map = new Map();
  for (let r = titulos + 1; r <= range.e.r; r++) {
    const cell = sheet[XLSX.utils.encode_cell({ r, c: colIdx })];
    if (cell && cell.t === 'n' && cell.w && cell.w !== String(cell.v) && sirve(cell.w)) {
      map.set(String(cell.v), cell.w);
    }
  }
  if (map.size === 0) return;

  for (const row of rawRows) {
    const v = row[columnName];
    if (typeof v === 'number') {
      const key = String(v);
      if (map.has(key)) row[columnName] = map.get(key);
    }
  }
}
