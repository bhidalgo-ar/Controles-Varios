// axtonGananciasParser.js — Los tres reportes de Ganancias de Axton que usa el paquete
//
//   · Reporte de conceptos ganancias: a qué acumulador manda Axton cada concepto. Uno por cliente.
//   · Reporte de Acumuladores: lo que Ganancias tomó de cada legajo. No dice de qué mes es.
//   · Control de Ganancias (4ta. categoría): lo mismo, un formulario por legajo, con el mes. Renglón por renglón lo lee
//     `axtonFormularioGanancias.js`.
//
// Acá sólo se leen. A dónde tenía que ir cada importe lo decide `js/controls/axtonGanancias.js`.
// Ver specs/importador-paquete-axton.md.

import { toNum } from '../utils/currency.js';
import { parseAcumuladores } from './acumuladoresParser.js';
import { unreadableText } from './importesIlegibles.js';
import { leerFormulariosGanancias } from './axtonFormularioGanancias.js';

const norm = (v) => String(v ?? '').replace(/\u00a0/g, ' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/\s+/g, ' ').trim();
const texto = (v) => String(v ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();

// ── Cómo se reconocen ────────────────────────────────────────────────────────

const COLUMNAS_CONCEPTOS = {
  codigo: 'numero', nombre: 'concepto', grupo: 'grupo', ganancias: 'ganancias', tipo: 'tipo ing/ded', excluyeSac: 'excluye sac t.', prorratea: 'prorratea',
};
const TITULO_CONTROL = /^control de retencion del impuesto a las ganancias/;

/** 'conceptosGanancias', 'acumuladores', 'controlGanancias' o null, por las primeras filas de la hoja. */
export function reconocerGanancias(rows) {
  for (const fila of rows.slice(0, 15)) {
    const h = (fila || []).map(norm).filter(Boolean);
    if (h.some(x => TITULO_CONTROL.test(x))) return 'controlGanancias';
    if (['numero', 'concepto', 'tipo ing/ded'].every(x => h.includes(x))) return 'conceptosGanancias';
    if (['legajo', 'nro', 'acumulador', 'operacion', 'valor'].every(x => h.includes(x))) return 'acumuladores';
  }
  return null;
}

// ── Reporte de conceptos ganancias ───────────────────────────────────────────

/**
 * @param {any[][]} rows
 * @returns {{ filas: { codigo, nombre, grupo, tipo: string, ganancias, excluyeSac, prorratea: boolean }[], fecha: string|null, empresa: string|null }}
 *   `fecha`: el día en que se bajó, como lo escribe el reporte.
 */
export function leerConceptosGanancias(rows) {
  const desde = rows.findIndex(f => { const h = (f || []).map(norm); return h.includes('numero') && h.includes('tipo ing/ded'); });
  const h = (rows[desde] || []).map(norm);
  const faltan = Object.values(COLUMNAS_CONCEPTOS).filter(c => !h.includes(c));
  if (faltan.length) throw new Error(`al Reporte de conceptos ganancias le faltan las columnas ${faltan.join(', ')}`);
  const col = Object.fromEntries(Object.entries(COLUMNAS_CONCEPTOS).map(([k, c]) => [k, h.indexOf(c)]));
  const si = (v) => norm(v) === 'si';
  const porCodigo = new Map();
  for (const f of rows.slice(desde + 1)) {
    const codigo = texto(f?.[col.codigo]).replace(/\.0+$/, '');
    if (!/^\d+$/.test(codigo)) continue;
    const fila = { codigo, nombre: texto(f[col.nombre]), grupo: texto(f[col.grupo]), tipo: texto(f[col.tipo]),
      ganancias: si(f[col.ganancias]), excluyeSac: si(f[col.excluyeSac]), prorratea: si(f[col.prorratea]) };
    const otra = porCodigo.get(codigo);
    if (otra && ['grupo', 'tipo', 'ganancias', 'excluyeSac'].some(k => otra[k] !== fila[k])) throw new Error(`el Reporte de conceptos ganancias trae dos veces el concepto ${codigo} con marcas distintas: no se sabe cuál vale`);
    porCodigo.set(codigo, fila);
  }
  const filas = [...porCodigo.values()];
  if (!filas.length) throw new Error('el Reporte de conceptos ganancias no trae ningún concepto');
  const arriba = rows.slice(0, desde).flat().map(texto).filter(Boolean);
  const despuesDe = (rotulo) => { const i = arriba.findIndex(x => norm(x).replace(/:$/, '') === rotulo); return i < 0 ? null : arriba[i + 1] ?? null; };
  return { filas, fecha: despuesDe('fecha'), empresa: despuesDe('empresa administrada') };
}

// ── Reporte de Acumuladores ──────────────────────────────────────────────────

/**
 * Lo que Ganancias tomó en el mes. Las filas con Operación «SUMA» son lo que venía acumulado de antes y quedan afuera; las
 * que no la tienen son lo del mes, una por liquidación. Un importe del mes que no se puede leer corta: sin él, el control
 * diría que Ganancias no lo tomó.
 * @returns {{ filas: { legajo, acumulador, nombre: string, importe: number }[], avisos: string[], empresa: string|null }}
 */
export function leerAcumuladoresDelMes(bytes) {
  const { parsedRows, parseMetadata } = parseAcumuladores(bytes);
  const delMes = parsedRows.filter(r => r.operacion !== 'SUMA');
  if (!delMes.length) throw new Error('el Reporte de Acumuladores trae sólo lo acumulado de antes (Operación «SUMA») y nada del mes');
  const ilegibles = delMes.flatMap(r => r.unreadable || []);
  if (ilegibles.length) throw new Error(`el Reporte de Acumuladores trae ${unreadableText(ilegibles)}`);
  const vacios = delMes.filter(r => r.valor === null);
  if (vacios.length) throw new Error(`el Reporte de Acumuladores trae ${vacios.length} filas del mes con el Valor vacío (la primera, legajo ${vacios[0].legajo}, acumulador ${vacios[0].nro})`);
  const empresas = [...new Set(parsedRows.map(r => r.empresa).filter(e => e && e.length > 5))];
  return {
    filas: delMes.map(r => ({ legajo: r.legajo, acumulador: String(r.nro), nombre: r.acumulador || '', importe: r.valor })),
    avisos: [...(parseMetadata.warnings || []), ...(empresas.length > 1 ? [`REVISAR, el Reporte de Acumuladores trae más de una empresa: ${empresas.join(', ')}.`] : [])],
    // La empresa viene en las filas «SUMA». Algunos clientes tienen ahí un código corto, que no sirve para comparar.
    empresa: empresas[0] || null,
  };
}

// ── Control de Ganancias ─────────────────────────────────────────────────────

/** Las columnas del formulario, siempre las mismas: Rubro, Inc, Detalle, Imp. 572, Anterior, Actual, Total, Tope, Determinado, Importes. */
const DETALLE = 2, ACTUAL = 5, DETERMINADO = 8;
const RETENCION = '1150';

/**
 * Lo que Ganancias tomó en el mes: la columna «Actual» de cada renglón que nombra un acumulador (Ac11xx) y, como
 * retención (1150), lo que el formulario dice que hay que retener. Un renglón en cero también sale: dice que el reporte lo mira.
 * `repetidos`: los legajos con más de un formulario. En Piano 11/2026 el de la mensual ya incluye el ajuste, y sumarlos lo contaría dos
 * veces: quien suma `filas` no puede usarlas.
 * @param {any[][]} rows
 * @returns {{ period: string, empresa: string|null, filas: { legajo, acumulador, nombre: string, importe: number }[], repetidos: string[], formularios: object[] }}
 *   `formularios`: los de `leerFormulariosGanancias`.
 */
export function leerControlGanancias(rows) {
  const filas = [];
  const periodos = new Set(), empresas = new Set(), ilegibles = [], vistos = new Set(), repetidos = new Set();
  let legajo = null, conColumnas = 0, formularios = 0;
  for (const [i, f] of rows.entries()) {
    const celdas = (f || []).map(texto);
    const con = (re) => celdas.map(c => c.match(re)).find(Boolean);
    if (celdas.some(c => /^C\.U\.I\.T\s*:/i.test(c)) && celdas[0]) empresas.add(celdas[0]);
    const per = con(/^Per[ií]odo:\s*(\d{1,2})\/(\d{4})$/i);
    if (per) periodos.add(`${per[2]}-${per[1].padStart(2, '0')}`);
    const emp = con(/^Empleado:\s*(\S+)\s*-/i);
    if (emp) { legajo = emp[1]; formularios++; if (vistos.has(legajo)) repetidos.add(legajo); vistos.add(legajo); continue; }
    if (norm(celdas[DETALLE]) === 'detalle') {
      if (norm(celdas[ACTUAL]) !== 'actual' || norm(celdas[DETERMINADO]) !== 'determinado') {
        throw new Error(`el Control de Ganancias no trae las columnas «Actual» y «Determinado» donde siempre (fila ${i + 1}): puede ser otra versión del reporte`);
      }
      conColumnas++;
      continue;
    }
    if (!legajo) continue;
    const detalle = celdas[DETALLE] || '';
    const ac = detalle.match(/\bAc\s?(\d{4})\b/i);
    const retiene = /^a retener/i.test(detalle);
    if (!ac && !retiene) continue;
    const crudo = f[ac ? ACTUAL : DETERMINADO];
    if (!texto(crudo)) continue;         // el renglón existe y este formulario no informa el mes (1137, las del 572)
    const importe = toNum(crudo);
    if (importe === null) { ilegibles.push(`legajo ${legajo}, ${detalle}`); continue; }
    filas.push({ legajo, acumulador: ac ? ac[1] : RETENCION, nombre: detalle.replace(/^[\d.]+\s+/, '').replace(/\s*\(?\bAc\s?\d{4}.*$/i, '').replace(/^A retener.*/i, 'Retención'), importe });
  }
  if (!formularios || conColumnas !== formularios) throw new Error(`el Control de Ganancias trae ${formularios} empleados y ${conColumnas} encabezados de columnas: no se puede leer entero`);
  if (periodos.size !== 1) throw new Error(periodos.size ? `el Control de Ganancias trae más de un mes (${[...periodos].sort().join(', ')}): bajalo de a uno` : 'el Control de Ganancias no dice de qué mes es');
  if (ilegibles.length) throw new Error(`el Control de Ganancias trae importes que no se pueden leer (${ilegibles.slice(0, 5).join('; ')})`);
  if (!filas.length) throw new Error('el Control de Ganancias no trae ningún importe del mes');
  return { period: [...periodos][0], empresa: [...empresas].join(' y ') || null, filas, repetidos: [...repetidos], formularios: leerFormulariosGanancias(rows) };
}
