// importesIlegibles.js — Qué celdas de importe no se pudieron leer, y cómo se cuentan en pantalla.
//
// Un importe que no se puede leer no vale 0 ni se adivina: la fila lo lleva marcado
// (`unreadable`) y el control decide qué deja sin calcular. Acá está cómo se detecta y
// cómo se nombra, igual para todos los lectores que lo usan.
/* global XLSX */
import { toNum, isUnreadableAmount } from '../utils/currency.js';
import { errorCells } from './leerHoja.js';

/**
 * Un lector de importes para una hoja: devuelve el número (o `null`) y anota la celda en
 * `unreadable` si tiene algo escrito que no es un importe. Incluye las celdas con error de
 * Excel, que `sheet_to_json` entrega vacías.
 *
 * @param {object} sheet hoja de SheetJS
 * @returns {(value: any, row: number, col: number, unreadable: Array<{ref: string, value: string}>) => number|null}
 *   `row` y `col` contados desde 1.
 */
export function amountReader(sheet) {
  const errors = new Map(errorCells(sheet).map(c => [`${c.row}|${c.col}`, c.value]));
  return (value, row, col, unreadable) => {
    const error = errors.get(`${row}|${col}`);
    if (error === undefined && !isUnreadableAmount(value)) return toNum(value);
    unreadable.push({
      ref: XLSX.utils.encode_cell({ r: row - 1, c: col - 1 }),
      value: String(error ?? value).trim().slice(0, 30),
    });
    return null;
  };
}

/**
 * "3 importes que no se pueden leer (K5 «S/D», K9 «#N/D» y 1 más)".
 * Nombra la celda y no a la persona. Con varios archivos, `file` dice en cuál está.
 *
 * @param {Array<{ref: string, value: string, file?: string}>} cells
 */
export function unreadableText(cells, max = 3) {
  const n = cells.length;
  const examples = cells.slice(0, max).map(c => `${c.ref} «${c.value}»${c.file ? ` de «${c.file}»` : ''}`).join(', ');
  return `${n} importe${n === 1 ? '' : 's'} que no se ${n === 1 ? 'puede' : 'pueden'} leer `
    + `(${n === 1 ? 'celda' : 'celdas'} ${examples}${n > max ? ` y ${n - max} más` : ''})`;
}
