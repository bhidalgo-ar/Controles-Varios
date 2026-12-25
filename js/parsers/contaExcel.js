// contaExcel.js — Parser de la Contabilidad Desglosada (CONTA)
//
// Formato esperado (fijo):
//   Hoja: la primera que tenga los títulos (ej: "Contabilidad desglosada 04-2026"): hay libros con el asiento adelante.
//   Encabezados: FEC_PAGO, ID_EMPLEADO, NOMBRE, APELLIDO_1, ID_CONCEPTO,
//                NOMBRE_LARGO, CUENTA_CONTAB, ID_CONTA, ID_CENTRO_COSTO,
//                CC_NOMBRE, DEBE, HABER, N_CUENTA_CONTABLE, DEBE_HABER.
//   En otra bajada, el nombre del centro se titula NOMBRE, como el del empleado:
//   es el que está a la derecha de ID_CENTRO_COSTO.
//   Una fila por (empleado, concepto, asiento). CC_NOMBRE = "Null" / vacío
//   son las cuentas que el asiento no abre por centro: no entran en el cruce por
//   CC. No se pierden: se devuelven sumadas por cuenta y concepto, marcadas con
//   `sin_cc`, porque el FAL viene así y se compara por total (D-129).
//
/* global XLSX */
import { mergeParsedFiles } from './mergeFiles.js';
import { leerLibro } from '../utils/leerExcel.js';
import { amountReader, unreadableText } from './importesIlegibles.js';
import { sheetRows, firstRowWithData, isHiddenSheet, severalSheetsText } from './leerHoja.js';

// La cuenta decide la categoría y el código de centro, el área: sin una de las dos, todo
// saldría sin categorizar o en otro centro sin que nadie diga que falta una columna.
const REQUIRED_HEADERS = ['ID_EMPLEADO', 'ID_CONCEPTO', 'CUENTA_CONTAB', 'ID_CENTRO_COSTO', 'CC_NOMBRE', 'DEBE', 'HABER'];

// Los títulos del asiento ya armado, que la Contabilidad real trae en otra hoja: tiene los importes sumados y no se
// confunde con la desglosada, así que no hay nada que elegir.
const ASIENTO_HEADERS = ['CUENTA_CONTAB', 'Suma de DEBE', 'Suma de HABER'];

/** ¿La hoja es ese asiento? Los títulos están arriba de todo o debajo de unas filas de tabla dinámica. */
const isAsientoSheet = sheet => sheetRows(sheet).slice(0, 10)
  .some(row => ASIENTO_HEADERS.every(h => row.some(c => norm(c) === h)));

/** La hoja de la desglosada: la primera con sus títulos en la primera fila, antes una a la vista que una oculta. Si ninguna, la primera, y el error dice qué le falta. */
function contaSheetName(workbook) {
  const isConta = name => {
    const rows = sheetRows(workbook.Sheets[name]);
    const titles = (rows[firstRowWithData(rows)] || []).map(norm);
    return REQUIRED_HEADERS.every(h => (h === 'CC_NOMBRE' ? centerNameColumn(titles) !== -1 : titles.includes(h)));
  };
  const found = workbook.SheetNames.filter(isConta);
  return found.find(n => !isHiddenSheet(workbook, n)) ?? found[0] ?? workbook.SheetNames[0];
}

function norm(v) { return v == null ? '' : String(v).trim(); }

/**
 * En qué columna está el nombre del centro de costo: CC_NOMBRE, en cualquier lugar. La bajada que lo titula NOMBRE, igual
 * que al del empleado, lo trae a la derecha de ID_CENTRO_COSTO: se toma si está pegado, o si hay otro NOMBRE a la
 * izquierda. Uno suelto más a la derecha puede ser el del empleado, y no se adivina.
 *
 * @param {string[]} titles los encabezados, en el orden del archivo
 * @returns {number} -1 si no está
 */
export function centerNameColumn(titles) {
  const named = titles.indexOf('CC_NOMBRE');
  if (named !== -1) return named;
  const center = titles.indexOf('ID_CENTRO_COSTO');
  const right  = titles.indexOf('NOMBRE', center + 1);
  return right === center + 1 || titles.lastIndexOf('NOMBRE', center) !== -1 ? right : -1;
}

/**
 * Parsea el Excel de Contabilidad Desglosada.
 *
 * Una celda de DEBE o HABER vacía es 0: cada fila trae uno de los dos. La que tiene algo
 * escrito que no es un importe queda en `null` y la fila lleva `unreadable` con la celda.
 *
 * @param {ArrayBuffer} arrayBuffer
 * @returns {{ parsedRows: object[], parseMetadata: object }}
 */
export function parseConta(arrayBuffer) {
  const workbook = leerLibro(arrayBuffer, { type: 'array', cellDates: false });
  const sheetName = contaSheetName(workbook);
  const sheet     = workbook.Sheets[sheetName];
  if (!sheet) throw new Error('El archivo no tiene hojas.');

  const rawRows = XLSX.utils.sheet_to_json(sheet, { defval: null });
  if (rawRows.length === 0) throw new Error('La hoja de Contabilidad está vacía.');

  // Validar columnas obligatorias contra los headers de la primera fila
  const headers = Object.keys(rawRows[0]);
  // SheetJS le pone `_1` al título repetido: con el NOMBRE del empleado adelante, el del centro llega como NOMBRE_1.
  const ccCol = headers.includes('CC_NOMBRE') ? 'CC_NOMBRE'
    : headers[centerNameColumn(headers.map(h => h.replace(/^NOMBRE_\d+$/, 'NOMBRE')))];
  const missing = REQUIRED_HEADERS.filter(h => !headers.includes(h) && !(h === 'CC_NOMBRE' && ccCol));
  if (missing.length > 0) {
    throw new Error(
      `Faltan columnas obligatorias en CONTA: ${missing.join(', ')}. `
      + `Encabezados encontrados: ${headers.join(', ')}`
    );
  }

  const readAmount = amountReader(sheet);
  const firstCol = XLSX.utils.decode_range(sheet['!ref']).s.c + 1;
  const debeCol  = firstCol + headers.indexOf('DEBE');
  const haberCol = firstCol + headers.indexOf('HABER');
  const allUnreadable = [];

  let descartadasSinCC = 0;
  const parsedRows = [];
  const sinCC = new Map();   // cuenta|concepto → fila sumada

  for (const row of rawRows) {
    const unreadable = [];
    const amount = (col, name) => {
      const before = unreadable.length;
      const n = readAmount(row[name], row.__rowNum__ + 1, col, unreadable);
      return unreadable.length > before ? null : (n ?? 0);
    };
    const debe  = amount(debeCol, 'DEBE');
    const haber = amount(haberCol, 'HABER');
    allUnreadable.push(...unreadable);

    const cc = norm(row[ccCol]);
    // CC nulo, vacío o literal "Null": fuera del cruce por centro, sumadas aparte.
    if (!cc || cc.toLowerCase() === 'null') {
      descartadasSinCC++;
      const cuenta   = norm(row['CUENTA_CONTAB']);
      const concepto = norm(row['ID_CONCEPTO']);
      const k = `${cuenta}|${concepto}`;
      let s = sinCC.get(k);
      if (!s) {
        s = {
          sin_cc: true, filas: 0, cuenta_contab: cuenta, id_concepto: concepto,
          n_cuenta_contable: norm(row['N_CUENTA_CONTABLE']), nombre_largo: norm(row['NOMBRE_LARGO']),
          debe: 0, haber: 0,
        };
        sinCC.set(k, s);
      }
      s.filas++;
      s.debe  += debe  ?? 0;
      s.haber += haber ?? 0;
      if (unreadable.length) (s.unreadable ||= []).push(...unreadable);
      continue;
    }

    parsedRows.push({
      id_empleado:       norm(row['ID_EMPLEADO']),
      nombre:            ccCol === 'NOMBRE' ? '' : norm(row['NOMBRE']),
      apellido_1:        norm(row['APELLIDO_1']),
      id_concepto:       norm(row['ID_CONCEPTO']),
      nombre_largo:      norm(row['NOMBRE_LARGO']),
      cc_nombre:         cc,
      id_centro_costo:   norm(row['ID_CENTRO_COSTO']),
      id_conta:          norm(row['ID_CONTA']),
      cuenta_contab:     norm(row['CUENTA_CONTAB']),
      n_cuenta_contable: norm(row['N_CUENTA_CONTABLE']),
      debe,
      haber,
      ...(unreadable.length ? { unreadable } : {}),
    });
  }

  const warnings = [
    severalSheetsText({ ...workbook, SheetNames: workbook.SheetNames.filter(n => n === sheetName || !isAsientoSheet(workbook.Sheets[n])) },
      sheetName),
    allUnreadable.length > 0 && `La Contabilidad trae ${unreadableText(allUnreadable)}.`,
  ].filter(Boolean);

  // `totalRows` cuenta sólo las filas con CC: es lo que se le muestra al analista.
  const totalRows = parsedRows.length;
  parsedRows.push(...sinCC.values());

  return {
    parsedRows,
    parseMetadata: {
      totalRows,
      descartadasSinCC,
      parsedAt:         new Date().toISOString(),
      ...(warnings.length ? { warnings } : {}),
    },
  };
}

/**
 * Combina varios archivos de Contabilidad Desglosada ya parseados en uno solo
 * (mismo formato, típicamente varios meses subidos juntos). La concatenación y
 * el aviso de filas idénticas entre archivos distintos son los de cualquier
 * casilla multi-archivo (`mergeParsedFiles`, D-109); lo propio de CONTA es
 * sumar las filas sin CC que cada archivo descartó.
 *
 * @param {Array<{ fileName: string, parsedRows: object[], parseMetadata: object }>} entries
 * @returns {{ parsedRows: object[], parseMetadata: object }}
 */
export function mergeContaFiles(entries) {
  // Las filas sumadas sin CC no llevan legajo: dos archivos de gente distinta
  // podrían coincidir. El aviso de filas idénticas mira sólo las que tienen CC.
  const merged = mergeParsedFiles(entries.map(e => ({ ...e, parsedRows: e.parsedRows.filter(r => !r.sin_cc) })));
  // Con varios archivos, la celda ilegible sola no alcanza para encontrarla: se le suma el archivo.
  const rowsOf = keep => entries.flatMap(e => e.parsedRows.filter(keep).map(r => (r.unreadable && entries.length > 1
    ? { ...r, unreadable: r.unreadable.map(c => ({ ...c, file: e.fileName })) } : r)));
  merged.parsedRows = [...rowsOf(r => !r.sin_cc), ...rowsOf(r => r.sin_cc)];
  let descartadasSinCC = 0;
  merged.parseMetadata.files = merged.parseMetadata.files.map((f, i) => {
    const n = entries[i].parseMetadata?.descartadasSinCC ?? 0;
    descartadasSinCC += n;
    return { ...f, descartadasSinCC: n };
  });
  merged.parseMetadata.descartadasSinCC = descartadasSinCC;
  const warnings = entries.flatMap(e => (e.parseMetadata?.warnings || []).map(w => `${e.fileName}: ${w}`));
  if (warnings.length) merged.parseMetadata.warnings = warnings;
  return merged;
}
