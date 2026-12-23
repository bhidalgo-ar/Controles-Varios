// contaExcel.js — Parser de la Contabilidad Desglosada (CONTA)
//
// Formato esperado (fijo):
//   Hoja: la primera del workbook (ej: "Contabilidad desglosada 04-2026").
//   Encabezados: FEC_PAGO, ID_EMPLEADO, NOMBRE, APELLIDO_1, ID_CONCEPTO,
//                NOMBRE_LARGO, CUENTA_CONTAB, ID_CONTA, ID_CENTRO_COSTO,
//                CC_NOMBRE, DEBE, HABER, N_CUENTA_CONTABLE, DEBE_HABER.
//   Una fila por (empleado, concepto, asiento). CC_NOMBRE = "Null" / vacío
//   son las cuentas que el asiento no abre por centro: no entran en el cruce por
//   CC. No se pierden: se devuelven sumadas por cuenta y concepto, marcadas con
//   `sin_cc`, porque el FAL viene así y se compara por total (D-129).
//
/* global XLSX */
import { mergeParsedFiles } from './mergeFiles.js';
import { leerLibro } from '../utils/leerExcel.js';

const REQUIRED_HEADERS = ['ID_EMPLEADO', 'ID_CONCEPTO', 'CC_NOMBRE', 'DEBE', 'HABER'];

function norm(v) { return v == null ? '' : String(v).trim(); }

function toNum(v) {
  if (v === null || v === undefined || String(v).trim() === '') return null;
  const n = Number(v);
  return isNaN(n) ? null : n;
}

/**
 * Parsea el Excel de Contabilidad Desglosada.
 * @param {ArrayBuffer} arrayBuffer
 * @returns {{ parsedRows: object[], parseMetadata: object }}
 */
export function parseConta(arrayBuffer) {
  const workbook = leerLibro(arrayBuffer, { type: 'array', cellDates: false });
  const sheet    = workbook.Sheets[workbook.SheetNames[0]];
  if (!sheet) throw new Error('El archivo no tiene hojas.');

  const rawRows = XLSX.utils.sheet_to_json(sheet, { defval: null });
  if (rawRows.length === 0) throw new Error('La hoja de Contabilidad está vacía.');

  // Validar columnas obligatorias contra los headers de la primera fila
  const headers = Object.keys(rawRows[0]);
  const missing = REQUIRED_HEADERS.filter(h => !headers.includes(h));
  if (missing.length > 0) {
    throw new Error(
      `Faltan columnas obligatorias en CONTA: ${missing.join(', ')}. `
      + `Encabezados encontrados: ${headers.join(', ')}`
    );
  }

  let descartadasSinCC = 0;
  const parsedRows = [];
  const sinCC = new Map();   // cuenta|concepto → fila sumada

  for (const row of rawRows) {
    const cc = norm(row['CC_NOMBRE']);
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
      s.debe  += toNum(row['DEBE'])  ?? 0;
      s.haber += toNum(row['HABER']) ?? 0;
      continue;
    }

    parsedRows.push({
      id_empleado:       norm(row['ID_EMPLEADO']),
      nombre:            norm(row['NOMBRE']),
      apellido_1:        norm(row['APELLIDO_1']),
      id_concepto:       norm(row['ID_CONCEPTO']),
      nombre_largo:      norm(row['NOMBRE_LARGO']),
      cc_nombre:         cc,
      id_centro_costo:   norm(row['ID_CENTRO_COSTO']),
      id_conta:          norm(row['ID_CONTA']),
      cuenta_contab:     norm(row['CUENTA_CONTAB']),
      n_cuenta_contable: norm(row['N_CUENTA_CONTABLE']),
      debe:              toNum(row['DEBE'])  ?? 0,
      haber:             toNum(row['HABER']) ?? 0,
    });
  }

  // `totalRows` cuenta sólo las filas con CC: es lo que se le muestra al analista.
  const totalRows = parsedRows.length;
  parsedRows.push(...sinCC.values());

  return {
    parsedRows,
    parseMetadata: {
      totalRows,
      descartadasSinCC,
      parsedAt:         new Date().toISOString(),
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
  for (const e of entries) merged.parsedRows.push(...e.parsedRows.filter(r => r.sin_cc));
  let descartadasSinCC = 0;
  merged.parseMetadata.files = merged.parseMetadata.files.map((f, i) => {
    const n = entries[i].parseMetadata?.descartadasSinCC ?? 0;
    descartadasSinCC += n;
    return { ...f, descartadasSinCC: n };
  });
  merged.parseMetadata.descartadasSinCC = descartadasSinCC;
  return merged;
}
