// axtonPaqueteParser.js — Leer una carpeta de reportes de Axton como un paquete
//
// El paquete de Meta4 lo arma una extracción: un CSV por tabla. El de Axton son los
// reportes que se bajan a mano de la pantalla, uno por mes, tal como salen. Acá se
// reconoce cuál es cada archivo **por lo que trae adentro** (nunca por el nombre), se lo
// lee con el lector que ya existe para ese reporte y se lo ordena por mes. Pasarlo a la
// forma que esperan los controles es de `js/controls/axtonPaquete.js`.
// Ver specs/importador-paquete-axton.md.
//
// Todavía no lo usa ninguna pantalla: sólo `scripts/correr-paquete-local.mjs --sistema axton`.

import { leerLibro } from '../utils/leerExcel.js';
import { sheetRows, firstRowWithData } from './leerHoja.js';
import { readTabAxton } from './tabAxtonReader.js';
import { readTotalesConcepto } from './totalesConceptoParser.js';

export const REPORTES_AXTON = {
  totales:      'Totales de Concepto (Listado Tabular)',
  tabulado:     'Tabulado (Resumen de Liquidación)',
  legajos:      'Reporte de Legajos',
  acreditacion: 'Listado de Acreditación',
};

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const norm = (v) => String(v ?? '').replace(/\u00a0/g, ' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/\s+/g, ' ').trim();

/** 'AAAA-MM' de "Noviembre 2026", o null. */
function mesEscrito(nombre, anio) {
  const i = MESES.indexOf(norm(nombre).replace('setiembre', 'septiembre'));
  return i < 0 ? null : `${anio}-${String(i + 1).padStart(2, '0')}`;
}

/**
 * La liquidación escrita en cada reporte, llevada a la misma clave. El mismo texto sale distinto:
 *   Totales:  "Liquidación: Mensual - Mensuales 11-2026 - (c)"
 *   Tabulado: "Mensual Noviembre 2026 (Mensuales 11-2026) - (c)"
 * @returns {{ clave: string, tipo: string|null, period: string|null }} `tipo` y `period` los dice sólo el Tabulado.
 */
export function leerLiquidacion(texto) {
  const s = String(texto ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  const t = s.match(/^(.*?)\s+(\p{L}+)\s+(\d{4})\s+\((.*)\)\s*-\s*\((\w+)\)$/u);
  const period = t && mesEscrito(t[2], t[3]);
  if (period) return { clave: norm(`${t[1]} - ${t[4]} - (${t[5]})`), tipo: t[1], period };
  return { clave: norm(s.replace(/^liquidaci[oó]n:\s*/i, '')), tipo: null, period: null };
}

const DE_LA_FICHA = ['f. antiguedad', 'f. egreso', 'mod de contr. legajo', 'f. vto. per. prueba'];
const DE_OTRO_REPORTE = /concepto|^nro$|licencia|ausencia|novedad|parentesco|familiar|vinculo/;

/** Qué reporte es, por la primera fila que tiene una columna "Legajo". `encontrado` va al mensaje si no se reconoce. */
export function reconocerReporte(rows) {
  const desde = firstRowWithData(rows);
  for (const fila of rows.slice(desde, desde + 12)) {
    const h = (fila || []).map(norm).filter(Boolean);
    if (!h.includes('legajo')) continue;
    const tiene = (...xs) => xs.every(x => h.includes(x));
    if (tiene('grupo', 'nro', 'concepto')) return { reporte: 'totales', encontrado: h };
    if (tiene('fecha acreditacion', 'cbu')) return { reporte: 'acreditacion', encontrado: h };
    if (h.some(x => /^\d+ ?- ?\S/.test(x)) && tiene('neto')) return { reporte: 'tabulado', encontrado: h };
    // El Reporte de Legajos tiene un dato que es sólo de la ficha. Uno de licencias, de familiares o de conceptos también puede traer el ingreso.
    if (tiene('f. ingreso') && h.some(x => DE_LA_FICHA.includes(x)) && !h.some(x => DE_OTRO_REPORTE.test(x))) return { reporte: 'legajos', encontrado: h };
    return { reporte: null, encontrado: h };
  }
  return { reporte: null, encontrado: [] };
}

const aIso = (v) => {
  if (v instanceof Date) return isNaN(v) ? null : v.toISOString().slice(0, 10);
  const s = String(v ?? '').trim();
  const m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : (s.match(/^\d{4}-\d{2}-\d{2}/)?.[0] ?? null);
};

/** Columnas del Reporte de Legajos que se usan. El diseño lo elige quien lo baja: la que no está queda sin leer y se dice. */
const COLUMNAS_LEGAJOS = {
  legajo: ['legajo'], ingreso: ['f. ingreso'], egreso: ['f. egreso'],
  finPrueba: ['f. vto. per. prueba'], modalidad: ['mod de contr. legajo'],
};

export function leerReporteLegajos(rows) {
  const desde = rows.findIndex(f => (f || []).some(c => norm(c) === 'legajo'));
  const h = (rows[desde] || []).map(norm);
  const idx = Object.fromEntries(Object.entries(COLUMNAS_LEGAJOS).map(([k, xs]) => [k, h.findIndex(x => xs.includes(x))]));
  const filas = [];
  for (const f of rows.slice(desde + 1)) {
    const legajo = String(f?.[idx.legajo] ?? '').trim();
    if (!legajo || /^total/i.test(legajo)) continue;
    const de = (k) => (idx[k] < 0 ? undefined : f[idx[k]]);
    filas.push({ legajo, ingreso: aIso(de('ingreso')), egreso: aIso(de('egreso')), finPrueba: aIso(de('finPrueba')),
      modalidad: String(de('modalidad') ?? '').trim() || null });
  }
  return { filas, columnas: Object.keys(idx).filter(k => idx[k] >= 0) };
}

/** El mes de un Tabulado: el que dicen sus liquidaciones. Con más de uno no se elige. */
function mesDelTabulado({ parsedRows, parseMetadata }) {
  const meses = [...new Set(parsedRows.map(r => leerLiquidacion(r.liquidacion).period).filter(Boolean))];
  if (meses.length > 1) throw new Error(`trae liquidaciones de más de un mes (${meses.sort().join(', ')}): bajalo de a un período`);
  const mes = meses[0] || parseMetadata.periodo;
  if (!mes) throw new Error('no dice de qué mes es: ni la columna "liquidacion" ni el encabezado traen el período');
  return mes;
}

/**
 * Lee los archivos de la carpeta y los ordena por mes.
 *
 * @param {{ name: string, bytes: Uint8Array }[]} files
 * @returns {{ meses: { period: string, totales?: object, tabulado?: object }[], legajos: object|null,
 *             acreditacion: { nombre: string, bytes: Uint8Array }[], leidos: object[], errores: string[] }}
 *   Un archivo que no se reconoce o no se puede leer va a `errores` con el motivo: nunca se saltea callado.
 */
export function leerCarpetaAxton(files) {
  const porMes = new Map();
  const out = { meses: [], legajos: null, acreditacion: [], leidos: [], errores: [] };
  const deCadaUno = new Map();            // 'reporte|mes' → archivo ya leído
  for (const f of files) {
    try {
      const wb = leerLibro(f.bytes, { type: 'array', cellDates: true });
      let hoja = null;
      for (const n of wb.SheetNames) {
        const rows = sheetRows(wb.Sheets[n]);
        const r = reconocerReporte(rows);
        if (r.reporte || !hoja) hoja = { ...r, rows };
        if (r.reporte) break;
      }
      if (!hoja?.reporte) {
        throw new Error('no es uno de los reportes que se leen ('
          + `${Object.values(REPORTES_AXTON).join(', ')}). ${hoja?.encontrado.length
            ? `Encabezados que trae: ${hoja.encontrado.slice(0, 8).join(', ')}` : 'No se encontró una columna "Legajo"'}`);
      }
      const { reporte, rows } = hoja;
      let period = null, dato;
      if (reporte === 'tabulado') { dato = readTabAxton(f.bytes); period = mesDelTabulado(dato); }
      if (reporte === 'totales') {
        dato = readTotalesConcepto(f.bytes);
        period = dato.parseMetadata.periodo;
        if (!period) throw new Error('no dice de qué mes es: ni el encabezado ni la columna de importe traen el período');
        if (!dato.parsedRows.some(r => r.grupo)) throw new Error('no trae la columna "Grupo": sin ella no se sabe qué concepto suma y cuál descuenta');
      }
      if (reporte === 'legajos') dato = leerReporteLegajos(rows);
      const clave = `${reporte}|${period ?? ''}`;
      if (period && deCadaUno.has(clave)) {
        throw new Error(`hay dos ${REPORTES_AXTON[reporte]} de ${period} (el otro es ${deCadaUno.get(clave)}): dejá uno solo, no se suman`);
      }
      deCadaUno.set(clave, f.name);
      out.leidos.push({ archivo: f.name, reporte, period, filas: dato?.parsedRows?.length ?? dato?.filas?.length ?? null,
        avisos: dato?.parseMetadata?.avisos || [] });
      if (reporte === 'acreditacion') out.acreditacion.push({ nombre: f.name, bytes: f.bytes });
      else if (reporte === 'legajos') {
        // Más de uno se junta: el de altas y bajas es el mismo reporte con otro diseño.
        out.legajos = { filas: [...(out.legajos?.filas || []), ...dato.filas], columnas: [...new Set([...(out.legajos?.columnas || []), ...dato.columnas])] };
      }
      else {
        if (!porMes.has(period)) porMes.set(period, { period });
        porMes.get(period)[reporte] = dato;
      }
    } catch (err) {
      out.errores.push(`${f.name}: ${err.message}.`);
    }
  }
  out.meses = [...porMes.values()].sort((a, b) => a.period.localeCompare(b.period));
  return out;
}
