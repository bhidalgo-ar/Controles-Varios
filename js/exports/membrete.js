// membrete.js — El logo de H&A y una línea con control, cliente y mes, arriba de un Excel (D-216)
//
// Va SÓLO en los Excel que lee una persona. Un archivo que después lee un sistema (el importador de novedades, el del
// banco, el GTN de GSMA, un asiento) o que copia el formato de un reporte no lo lleva: dos filas de más lo rompen.
// Por eso lo pide cada export, con `downloadWorkbook(wb, archivo, { control, period })`, y no sale por defecto.
//
// El libro llega armado, con sus fórmulas ya escritas: acá se corre la hoja dos filas para abajo y con ella todo lo que
// nombra una fila (fórmulas, celdas combinadas, filtro y panel fijo). Lo que NO se corre es una fórmula de otra hoja que
// apunte a la primera: hoy ningún export con membrete la tiene.

import { periodToLabel } from '../utils/dates.js';

/** Filas que ocupa: la del logo y la de la línea. */
export const FILAS_DEL_MEMBRETE = 2;

const LOGO_URL = 'assets/marca/logo-excel.png';
/** En píxeles de pantalla. El archivo mide el doble, para que se vea nítido. */
const LOGO = { width: 155, height: 32 };

let cliente = '';

/** De qué cliente es lo que está en pantalla: lo avisa la pantalla que muestra los resultados. */
export function fijarClienteDelExcel(nombre) {
  cliente = String(nombre ?? '').trim();
}

/** "Control de Netos · Cliente Demo A · Noviembre 2026": lo que falta no deja un separador suelto. */
export function lineaDelMembrete({ control, period }) {
  const mes = /^\d{4}-\d{2}$/.test(period ?? '') ? periodToLabel(period) : String(period ?? '');
  return [control, cliente, mes].filter(Boolean).join(' · ');
}

/** `B7` → `B9`, `$C$3:$C$8` → `$C$5:$C$10`. Lo que va entre comillas y las referencias a otra hoja quedan igual. */
export function correrReferencias(texto, filas) {
  return String(texto).replace(/"[^"]*"|(?:'[^']+'|[\w.]+)!\$?[A-Z]{1,3}\$?\d+(?::\$?[A-Z]{1,3}\$?\d+)?|(?<![\w.])(\$?[A-Z]{1,3}\$?)(\d+)(?![\w(.])/g,
    (todo, columna, fila) => (columna ? `${columna}${Number(fila) + filas}` : todo));
}

function correrFiltro(filtro, filas) {
  if (!filtro) return filtro;
  if (typeof filtro === 'string') return correrReferencias(filtro, filas);
  const punto = (p) => (typeof p === 'string' ? correrReferencias(p, filas) : { ...p, row: p.row + filas });
  return { from: punto(filtro.from), to: punto(filtro.to) };
}

/** Corre toda la hoja `filas` para abajo. */
export function correrHoja(ws, filas) {
  const model = ws.model;
  const celda = (c) => ({
    ...c,
    address: correrReferencias(c.address, filas),
    ...(c.formula ? { formula: correrReferencias(c.formula, filas) } : {}),
  });
  // ExcelJS descarta el estilo de las celdas tapadas por una combinación, y ahí vive el borde del encabezado.
  const tapadas = model.rows.flatMap(r => r.cells.filter(c => c.master && c.style).map(c => [correrReferencias(c.address, filas), c.style]));
  for (const rango of model.merges) ws.unMergeCells(rango);
  ws.model = {
    ...model,
    rows: model.rows.map(r => ({ ...r, number: r.number + filas, cells: r.cells.map(celda) })),
    mergeCells: model.merges.map(m => correrReferencias(m, filas)),
    views: (model.views || []).map(v => (v.state === 'frozen' && v.ySplit ? { ...v, ySplit: v.ySplit + filas } : v)),
    autoFilter: correrFiltro(model.autoFilter, filas),
  };
  for (const [direccion, estilo] of tapadas) ws.getCell(direccion).style = estilo;
}

let logoPromise = null;
/** El logo como lo pide ExcelJS, o null si no se pudo leer: el Excel sale igual, con la línea sola. */
function leerLogo() {
  logoPromise ??= fetch(LOGO_URL)
    .then(r => (r.ok ? r.arrayBuffer() : null))
    .catch(() => null)
    .then(buffer => { if (!buffer) logoPromise = null; return buffer; });
  return logoPromise;
}

/** Pone el logo y la línea arriba de la primera hoja, que es la que se ve al abrir el archivo. */
export async function ponerMembrete(wb, datos) {
  const ws = wb.worksheets[0];
  const logo = await leerLogo();
  correrHoja(ws, FILAS_DEL_MEMBRETE);

  ws.getRow(1).height = 32;
  if (logo) {
    ws.addImage(wb.addImage({ buffer: logo, extension: 'png' }), { tl: { col: 0.08, row: 0.12 }, ext: LOGO, editAs: 'absolute' });
  }
  const linea = ws.getCell('A2');
  linea.value = lineaDelMembrete(datos);
  linea.font = { name: 'Calibri', size: 11, bold: true };
  linea.alignment = { vertical: 'middle', wrapText: false };
  ws.getRow(2).height = 22;
}
