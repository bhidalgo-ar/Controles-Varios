// axtonCargadoParser.js — Lo que está cargado en Axton, y lo que se contabilizó (D-225)
//
// Los tres reportes del paquete de Axton que no son la liquidación: la Consulta de novedades (lo que se cargó para el
// mes), el Reporte de Conceptos (lo que queda fijo en el legajo) y el Asiento de Sueldos con el detalle por concepto. Los
// controles los comparan contra lo liquidado: `js/controls/axtonCargado.js`.
//
// Lo que no se puede leer no se completa: una cantidad ilegible sale como `ilegible` con el legajo, y lo que está en
// blanco es `null`, no cero.

import { toNum, isUnreadableAmount } from '../utils/currency.js';

const norm = (v) => String(v ?? '').replace(/\u00a0/g, ' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/\s+/g, ' ').trim();

/** Qué columnas usa cada reporte y cómo se llaman. Las que no llevan `?` tienen que estar. */
const COLUMNAS = {
  novedades: { legajo: ['legajo'], codigo: ['cod', 'cod.'], concepto: ['concepto'], cantidad: ['cantidad'], importe: ['importe'],
    devengado: ['fecha dev.', 'fecha dev'], liquidacion: ['tipo liquidacion'], 'procesada?': ['proc.', 'proc'] },
  conceptosFijos: { legajo: ['numero'], codigo: ['connro'], concepto: ['concepto'], cantidad: ['cantidad'], importe: ['importe'],
    'inicio?': ['inicio'], 'fin?': ['fin'], 'tabla?': ['tabla'], 'empresa?': ['empresa'] },
  asiento: { legajo: ['legajo'], cuenta: ['cuenta'], codigo: ['nro'], grupo: ['grupo'], importe: ['importe'],
    'nombreCuenta?': ['descripcion'], 'debe?': ['debe'], 'haber?': ['haber'] },
};
const indices = (h, reporte) => {
  const out = {};
  for (const [k, nombres] of Object.entries(COLUMNAS[reporte])) {
    const i = h.findIndex(x => nombres.includes(x));
    if (i < 0 && !k.endsWith('?')) return null;
    out[k.replace('?', '')] = i;
  }
  return out;
};

/** Qué reporte de éstos es, por sus encabezados ya normalizados. `asientoSinConcepto`: el asiento bajado sólo por cuenta. */
export function reconocerCargado(h) {
  const r = Object.keys(COLUMNAS).find(k => indices(h, k));
  if (r) return r;
  return h.includes('cuenta') && h.includes('debe') && h.includes('haber') ? 'asientoSinConcepto' : null;
}

/** La fila de encabezados y lo que hay abajo. */
function abrir(rows, reporte) {
  for (let i = 0; i < Math.min(rows.length, 40); i++) {
    const idx = indices((rows[i] || []).map(norm), reporte);
    if (idx) return { idx, filas: rows.slice(i + 1), antes: rows.slice(0, i) };
  }
  throw new Error('no se encontró la fila de títulos');
}
/** `{ v }` = el número, `null` si está en blanco; `ilegible` si hay algo escrito que no es un número. */
const leer = (v) => ({ v: toNum(v), ilegible: isUnreadableAmount(v) });
const texto = (v) => String(v ?? '').trim();
const codigo = (v) => texto(v).replace(/\.0+$/, '');
const esLegajo = (v) => !!texto(v) && !/^(sub)?total/i.test(texto(v));

/** 'AAAA-MM-DD' de lo que escribe Axton: 20260801, 01/08/2026 o una fecha de Excel. null si no hay o no se entiende. */
function fecha(v) {
  if (v instanceof Date) return isNaN(v) ? null : v.toISOString().slice(0, 10);
  const s = texto(v);
  const j = s.match(/^(\d{4})(\d{2})(\d{2})$/) || s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (j) return j.slice(1, 4).join('-');
  const m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null;
}

/** El mes que más se repite. */
function mesDe(filas) {
  const n = new Map();
  for (const f of filas) if (f.period) n.set(f.period, (n.get(f.period) || 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))[0]?.[0] ?? null;
}

/**
 * Consulta de novedades. El mes de cada una es el de la liquidación donde entró («Mensual 202611 (…)») y, si no lo dice, el
 * devengado: un retroactivo se devengó antes y se paga ahora.
 * @returns {{ filas: object[], period: string|null, avisos: string[] }}
 */
export function leerNovedadesAxton(rows) {
  const { idx, filas } = abrir(rows, 'novedades');
  const out = [];
  for (const f of filas) {
    if (!f || !esLegajo(f[idx.legajo]) || !codigo(f[idx.codigo])) continue;
    const liquidacion = texto(f[idx.liquidacion]);
    const mes = liquidacion.match(/\b(20\d{2})(0[1-9]|1[0-2])\b/), dev = fecha(f[idx.devengado]);
    const cant = leer(f[idx.cantidad]), imp = leer(f[idx.importe]);
    out.push({ legajo: texto(f[idx.legajo]), codigo: codigo(f[idx.codigo]), concepto: texto(f[idx.concepto]), cantidad: cant.v, importe: imp.v,
      ilegible: cant.ilegible || imp.ilegible, liquidacion, devengado: dev, period: mes ? `${mes[1]}-${mes[2]}` : dev?.slice(0, 7) ?? null,
      procesada: idx.procesada < 0 || !texto(f[idx.procesada]) ? null : /^s/i.test(texto(f[idx.procesada])) });
  }
  if (!out.length) throw new Error('no trae ninguna novedad: fijate con qué filtros se bajó');
  const period = mesDe(out), otros = out.filter(f => f.period !== period).length;
  if (!period) throw new Error('no dice de qué mes son las novedades: ni la columna «Tipo Liquidación» ni «Fecha Dev.» lo traen');
  return { filas: out.filter(f => f.period === period), period,
    avisos: otros ? [`Trae ${otros} ${otros === 1 ? 'novedad' : 'novedades'} de otro mes: no se ${otros === 1 ? 'usa' : 'usan'}.`] : [] };
}

/** Reporte de Conceptos: lo que está fijo en el legajo. Lo que es de una categoría o de un convenio no se mira. */
export function leerConceptosFijos(rows) {
  const { idx, filas } = abrir(rows, 'conceptosFijos');
  const de = (f, k) => (idx[k] < 0 ? undefined : f[idx[k]]);
  const out = [];
  let otraTabla = 0;
  for (const f of filas) {
    if (!f || !esLegajo(f[idx.legajo]) || !codigo(f[idx.codigo])) continue;
    if (texto(de(f, 'tabla')) && norm(de(f, 'tabla')) !== 'legajo') { otraTabla++; continue; }
    const cant = leer(f[idx.cantidad]), imp = leer(f[idx.importe]);
    out.push({ legajo: codigo(f[idx.legajo]), codigo: codigo(f[idx.codigo]), concepto: texto(f[idx.concepto]), cantidad: cant.v, importe: imp.v,
      ilegible: cant.ilegible || imp.ilegible, inicio: fecha(de(f, 'inicio')), fin: fecha(de(f, 'fin')) });
  }
  if (!out.length) throw new Error('no trae ningún concepto cargado en un legajo');
  return { filas: out, empresa: texto(de(filas.find(f => texto(de(f || [], 'empresa'))) || [], 'empresa')) || null,
    avisos: otraTabla ? [`${otraTabla} ${otraTabla === 1 ? 'renglón es de una categoría o un convenio y no se mira' : 'renglones son de una categoría o un convenio y no se miran'}.`] : [] };
}

/**
 * Asiento de Sueldos con el detalle por concepto. El importe va con signo: positivo es debe y negativo es haber.
 * @returns {{ filas: { legajo: string, cuenta: string, nombreCuenta: string, codigo: string, grupo: string, importe: number|null }[], period: string, empresa: string|null, avisos: string[] }}
 */
export function leerAsientoAxton(rows) {
  const { idx, filas, antes } = abrir(rows, 'asiento');
  const dato = (re) => { const f = antes.find(x => re.test(norm(x?.[0]))); return f ? f.slice(1).map(texto).find(Boolean) ?? null : null; };
  const m = String(dato(/^periodo/) ?? '').match(/\b(0?[1-9]|1[0-2])[/-](20\d{2})\b/);
  if (!m) throw new Error('no dice de qué mes es: falta el renglón «Periodo» de arriba de todo');
  const out = [];
  let distintos = 0;
  for (const f of filas) {
    if (!f || !esLegajo(f[idx.legajo]) || !texto(f[idx.cuenta])) continue;
    const { v: importe } = leer(f[idx.importe]);
    if (idx.debe >= 0 && idx.haber >= 0 && importe !== null) {
      const neto = (toNum(f[idx.debe]) || 0) - (toNum(f[idx.haber]) || 0);
      if (Math.abs(neto - importe) > 0.01) distintos++;
    }
    out.push({ legajo: texto(f[idx.legajo]), cuenta: codigo(f[idx.cuenta]), nombreCuenta: idx.nombreCuenta < 0 ? '' : texto(f[idx.nombreCuenta]),
      codigo: codigo(f[idx.codigo]), grupo: norm(f[idx.grupo]), importe });
  }
  if (!out.length) throw new Error('no trae ningún renglón con legajo');
  if (distintos) throw new Error(`en ${distintos} renglones el Debe menos el Haber no da el Importe: bajalo de nuevo, sin tocarlo`);
  return { filas: out, period: `${m[2]}-${m[1].padStart(2, '0')}`, empresa: dato(/^empresa/), avisos: [] };
}
