// escalaComercioParser.js — Parser de la escala salarial del convenio de Comercio
//
// Es la planilla que el estudio mantiene con el básico de convenio por categoría,
// una columna por mes (la pestaña se llama "ESCALA COM" en el archivo de Sportline).
// La usa el Control de Netos para verificar que el básico liquidado sea el que le
// corresponde a la categoría del empleado.
//
// Formato esperado:
//   Fila 1: encabezados — código de categoría, nombre de categoría, y una columna
//           por mes con el básico. El encabezado del mes es texto libre del estudio
//           ("1002 Basico mayo 2026"), así que **no se interpreta el mes**: se
//           guarda el encabezado tal cual y el control informa contra cuál coincidió.
//   Fila 2+: una fila por categoría.
//
// Por qué no se elige "la columna del mes": el analista tendría que acertarla y un
// error ahí compara contra la escala equivocada sin que nada avise. El control
// prueba el básico contra TODAS las columnas de mes e informa cuál matcheó — si un
// legajo matchea con un mes distinto al del resto, eso mismo es el hallazgo.
//
// La categoría que queda sin básico no desaparece callada: sale en `warnings`, que se ve al subir el archivo.
//
/* global XLSX */
import { leerLibro } from '../utils/leerExcel.js';
import { toNum, isUnreadableAmount } from '../utils/currency.js';
import { errorCells } from './leerHoja.js';
export { detectHeaders } from './nominaMaestra.js';

// Alias aceptados para las dos columnas de identificación. El resto de las
// columnas numéricas se toman como escalas mensuales.
const COD_CAT_ALIASES   = ['cod cat', 'codigo categoria', 'código categoría', 'cod categoria', 'codigo', 'código'];
const CATEGORIA_ALIASES = ['categoria', 'categoría', 'descripcion', 'descripción'];

const normalize = (s) => String(s ?? '')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * Clave de comparación de una categoría: sin acentos, sin dobles espacios, en minúscula y sin distinguir singular
 * de plural. El Tabulado dice «CAJERO B» y la escala, «Cajeros B». Las palabras de tres letras o menos quedan enteras.
 */
export function categoriaKey(value) {
  return normalize(value).replace(/\p{L}{4,}/gu, palabra => palabra.replace(/e?s?$/, ''));
}

/**
 * Parsea la escala salarial del convenio.
 *
 * @param {ArrayBuffer} arrayBuffer
 * @returns {{ parsedRows: object[], parseMetadata: object }}
 * @throws {Error} con mensaje en español si el archivo no tiene la forma esperada
 */
export function parseEscalaComercio(arrayBuffer) {
  const workbook = leerLibro(arrayBuffer, { type: 'array', cellDates: false });

  // La escala puede venir en un libro con varias pestañas (la de Sportline trae
  // además el cálculo de sueldos y los tabulados). Se busca la que tenga las dos
  // columnas de identificación; si ninguna las tiene, se corta diciendo qué se
  // esperaba, en vez de leer la primera hoja y mapear cualquier cosa. Entre
  // varias gana la que más se parece a una escala: un tabulado también trae
  // "Descripcion", y hasta "Categoria", pero al lado tiene un legajo.
  let sheet = null;
  let sheetName = '';
  let puntaje = -1;
  for (const name of workbook.SheetNames) {
    const rows = XLSX.utils.sheet_to_json(workbook.Sheets[name], { defval: null });
    if (rows.length === 0) continue;
    const headers = Object.keys(rows[0]).map(normalize);
    if (!headers.some(h => CATEGORIA_ALIASES.includes(h))) continue;
    const p = (/escala/i.test(name) ? 4 : 0) + (headers.includes('categoria') ? 2 : 0)
      + (headers.some(h => h.includes('legajo')) ? 0 : 3);
    if (p > puntaje) { sheet = workbook.Sheets[name]; sheetName = name; puntaje = p; }
  }

  if (!sheet) {
    throw new Error(
      'No encontré la escala salarial en este archivo. Se esperaba una hoja con una columna '
      + `"Categoria" y una columna por mes con el básico. Hojas encontradas: ${workbook.SheetNames.join(', ')}.`
    );
  }

  const rawRows = XLSX.utils.sheet_to_json(sheet, { defval: null });
  const fileHeaders = Object.keys(rawRows[0]);

  const codCatHeader    = fileHeaders.find(h => COD_CAT_ALIASES.includes(normalize(h))) || null;
  const categoriaHeader = fileHeaders.find(h => normalize(h) === 'categoria')
    ?? fileHeaders.find(h => CATEGORIA_ALIASES.includes(normalize(h)));

  // Las columnas de escala son todas las que no son de identificación y traen
  // al menos un importe, escrito como número o como texto ("850.000,00"). El
  // texto cuenta sólo si toda la columna son importes con separador: un "Nivel"
  // con 1, 2 y 3 no es un básico. Un encabezado vacío no cuenta: sheet_to_json le pone
  // "__EMPTY" y una columna sin nombre no se puede informar después.
  const escalaHeaders = fileHeaders.filter(h => {
    if (h === codCatHeader || h === categoriaHeader) return false;
    if (/^__EMPTY/.test(h)) return false;
    if (rawRows.some(r => typeof r[h] === 'number' && r[h] > 0)) return true;
    const escritas = rawRows.map(r => r[h]).filter(v => v !== null && String(v).trim() !== '');
    return escritas.some(v => /\d[.,]\d/.test(v) && toNum(v) > 0) && escritas.every(v => !isUnreadableAmount(v));
  });

  if (escalaHeaders.length === 0) {
    throw new Error(
      'La escala no tiene ninguna columna de básicos. Se esperaba al menos una columna con '
      + `importes por categoría (ej. "1002 Basico mayo 2026"). Columnas encontradas: ${fileHeaders.join(', ')}.`
    );
  }

  const parsedRows = [];
  const sinBasico  = [];   // categorías que quedan afuera de la escala
  const ilegibles  = [];   // básicos escritos que no son un importe
  for (const raw of rawRows) {
    const categoria = raw[categoriaHeader];
    if (categoria === null || categoria === undefined || String(categoria).trim() === '') continue;

    const basicos = {};
    for (const h of escalaHeaders) {
      const v = toNum(raw[h]);
      if (v !== null && v > 0) basicos[h] = v;
      else if (isUnreadableAmount(raw[h])) ilegibles.push(`${String(categoria).trim()}, «${h}»: "${raw[h]}"`);
    }
    if (Object.keys(basicos).length === 0) { sinBasico.push(String(categoria).trim()); continue; }

    parsedRows.push({
      codCategoria: codCatHeader ? raw[codCatHeader] : null,
      categoria:    String(categoria).trim(),
      categoriaKey: categoriaKey(categoria),
      basicos,
    });
  }

  if (parsedRows.length === 0) {
    throw new Error(
      `La hoja "${sheetName}" no tiene ninguna categoría con básico. Se esperaba una fila por `
      + 'categoría del convenio con su básico del mes.'
    );
  }

  // Las celdas con error de Excel llegan vacías de `sheet_to_json`: el básico falta y hay que decirlo igual.
  // Sólo las de las columnas de básico: el resto de la planilla del estudio no se usa.
  const filaTitulos = XLSX.utils.decode_range(sheet['!ref']).s.r;
  const tituloDe = (col) => { const c = sheet[XLSX.utils.encode_cell({ r: filaTitulos, c: col - 1 })]; return String(c?.w ?? c?.v ?? ''); };
  for (const e of errorCells(sheet)) {
    if (escalaHeaders.includes(tituloDe(e.col))) ilegibles.push(`celda ${e.ref}: "${e.value}"`);
  }
  const lista = (items) => `${items.slice(0, 5).join(', ')}${items.length > 5 ? ', …' : ''}`;
  const warnings = [
    sinBasico.length > 0 && `${sinBasico.length} ${sinBasico.length === 1 ? 'categoría no tiene' : 'categorías no tienen'} ningún básico `
      + `y ${sinBasico.length === 1 ? 'queda' : 'quedan'} afuera de la escala: ${lista(sinBasico)}.`,
    ilegibles.length > 0 && `${ilegibles.length} ${ilegibles.length === 1 ? 'básico no se pudo' : 'básicos no se pudieron'} leer: ${lista(ilegibles)}.`,
  ].filter(Boolean);

  return {
    parsedRows,
    parseMetadata: {
      ...(warnings.length ? { warnings } : {}),
      totalRows:     parsedRows.length,
      sheetName,
      escalaColumns: escalaHeaders,
    },
  };
}
