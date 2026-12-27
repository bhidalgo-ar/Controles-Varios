// exportData.js — Helpers compartidos para exportar tablas de resultados.
//
// Antes cada control (brutos.js, catXEmpleados.js, gsPers.js, nr.js, etc.)
// tenía su propia copia de loadExcelJS()/downloadXlsx() — 7 veces el mismo
// código. Ahora viven acá una sola vez, más CSV y copiar al portapapeles.

// Versión fija, de jsdelivr, con huella (integridad): si el archivo que llega no
// es exactamente el de esta versión, el navegador no lo ejecuta. Al cambiar la
// versión hay que recalcular la huella, tocar la política de index.html y dejar la
// misma en node_modules (lo mira tests/libreriasCdn.test.js).
export const EXCELJS_VERSION = '4.4.0';
export const EXCELJS_URL = `https://cdn.jsdelivr.net/npm/exceljs@${EXCELJS_VERSION}/dist/exceljs.min.js`;
export const EXCELJS_SRI = 'sha384-Pqp51FUN2/qzfxZxBCtF0stpc9ONI6MYZpVqmo8m20SoaQCzf+arZvACkLkirlPz';

let exceljsPromise = null;

/**
 * Carga ExcelJS (CDN) una sola vez, sin importar cuántos controles la pidan
 * en paralelo. ExcelJS (no SheetJS) porque el export necesita estilos/colores
 * de celda que SheetJS community no soporta.
 *
 * @returns {Promise<object>} el objeto ExcelJS global (equivalente a leer
 *   `window.ExcelJS` después de esperar esta promesa) — devolverlo importa:
 *   la mayoría de los llamadores lo ignoran y usan `window.ExcelJS` directo,
 *   pero al menos uno usa el valor de retorno, así que las dos ramas tienen
 *   que resolver con la librería y no con `undefined` ni con el Event de load.
 */
export function loadExcelJS() {
  if (window.ExcelJS) return Promise.resolve(window.ExcelJS);
  if (!exceljsPromise) {
    exceljsPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = EXCELJS_URL;
      s.integrity = EXCELJS_SRI;
      s.crossOrigin = 'anonymous';
      s.onload = () => resolve(window.ExcelJS);
      s.onerror = () => {
        exceljsPromise = null; // permitir reintentar si falló por conexión
        reject(new Error('No se pudo cargar ExcelJS. Verificá la conexión a internet.'));
      };
      document.head.appendChild(s);
    });
  }
  return exceljsPromise;
}

/**
 * Dispara la descarga de un Workbook de ExcelJS ya armado.
 *
 * @param {{ control: string, period?: string }} [membrete] - el logo y la línea de arriba. Sólo para un Excel que lee
 *   una persona: el que lee un sistema no lo lleva (ver js/exports/membrete.js).
 */
export async function downloadWorkbook(wb, fileName, membrete) {
  if (membrete) await (await import('../exports/membrete.js')).ponerMembrete(wb, membrete);
  const buf = await wb.xlsx.writeBuffer();
  downloadBlob(
    new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    fileName
  );
}

/**
 * Exporta filas a un .csv. Separador ";" (no ",") porque en configuración
 * regional Argentina el "," es el separador decimal y Excel lo interpreta mal.
 *
 * @param {string[]} headers
 * @param {Array<Array<string|number|null>>} rows
 * @param {string} fileName
 */
export function downloadCsv(headers, rows, fileName) {
  const lines = [headers.map(escCsv).join(';'), ...rows.map(row => row.map(escCsv).join(';'))];
  // BOM al inicio para que Excel en Windows detecte UTF-8 y no rompa los acentos.
  downloadBlob(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' }), fileName);
}

/** El nombre del archivo que baja lo que se está viendo: con menos filas que la tabla entera, lo dice (D-184). */
export const nombreSegunFiltro = (nombre, filas, total) => (filas < total ? nombre.replace(/(?=\.\w+$)/, '_filtrado') : nombre);

/**
 * Copia filas al portapapeles como TSV (tab-separated) — se pega directo en
 * Excel/Sheets respetando columnas.
 *
 * @param {string[]} headers
 * @param {Array<Array<string|number|null>>} rows
 */
export async function copyRowsToClipboard(headers, rows) {
  const tsvLine = cells => cells.map(textoDeCelda).join('\t');
  const text = [tsvLine(headers), ...rows.map(tsvLine)].join('\n');
  await navigator.clipboard.writeText(text);
}

/**
 * El texto de una celda del .csv o de lo copiado. Un número con decimales sale con coma, que es lo que entiende el Excel
 * de acá: con punto lo toma como texto, o corre los miles. Y sin la cola de la cuenta (1234.5600000000002): hasta
 * 4 decimales, que alcanzan para una cantidad o un porcentaje. Sin dato, vacío: no es lo mismo que 0.
 */
export function textoDeCelda(v) {
  if (v === null || v === undefined) return '';
  if (typeof v !== 'number') return String(v);
  if (!Number.isFinite(v)) return '';
  return String(Number(v.toFixed(4)) || 0).replace('.', ',');
}

function escCsv(v) {
  const s = textoDeCelda(v);
  return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function downloadBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
