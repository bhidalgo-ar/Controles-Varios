// axtonPaqueteParser.js — Leer una carpeta de reportes de Axton como un paquete
//
// El paquete de Meta4 lo arma una extracción: un CSV por tabla. El de Axton son los
// reportes que se bajan a mano de la pantalla, uno por mes, tal como salen. Acá se
// reconoce cuál es cada archivo **por lo que trae adentro** (nunca por el nombre), se lo
// lee con el lector que ya existe para ese reporte y se lo ordena por mes. Pasarlo a la
// forma que esperan los controles es de `js/controls/axtonPaquete.js`.
// Ver specs/importador-paquete-axton.md.
//
// Lo usan la pantalla «Paquete de Axton» y `scripts/correr-paquete-local.mjs --sistema axton`.

import { leerLibro } from '../utils/leerExcel.js';
import { sheetRows, firstRowWithData } from './leerHoja.js';
import { readTabAxton } from './tabAxtonReader.js';
import { readTotalesConcepto } from './totalesConceptoParser.js';
import { reconocerGanancias, leerConceptosGanancias, leerAcumuladoresDelMes, leerControlGanancias } from './axtonGananciasParser.js';
import { esFormulario572, leerFormulario572 } from './axtonFormulario572.js';
import { reconocerCargado, leerNovedadesAxton, leerConceptosFijos, leerAsientoAxton } from './axtonCargadoParser.js';
import { mensajeErrorSeguido } from '../utils/mensajeError.js';

export const REPORTES_AXTON = {
  totales:      'Totales de Concepto (Listado Tabular)',
  tabulado:     'Tabulado (Resumen de Liquidación)',
  legajos:      'Reporte de Legajos',
  acreditacion: 'Listado de Acreditación',
  conceptosGanancias: 'Reporte de conceptos ganancias',
  acumuladores: 'Reporte de Acumuladores',
  controlGanancias: 'Control de Ganancias',
  formulario572: 'Consulta Formulario 572',
  novedades:    'Consulta de novedades',
  conceptosFijos: 'Reporte de Conceptos',
  asiento:      'Asiento de Sueldos con el detalle por concepto',
};
/** Los que se leen de una sola vez y no dicen de qué mes son: dos no se pueden distinguir ni sumar. */
const UNO_SOLO = new Set(['conceptosGanancias', 'acumuladores', 'formulario572']);
/** Lo cargado y lo contabilizado: qué distingue a un renglón de otro. Dos archivos del mismo mes se suman si no repiten ninguno. */
const RENGLON = {
  novedades: (f) => f.liquidacion,
  conceptosFijos: (f) => `${f.legajo}|${f.codigo}|${f.cantidad}|${f.importe}|${f.inicio}`,
  asiento: (f) => `${f.legajo}|${f.cuenta}|${f.codigo}|${f.importe}`,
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
 * Sin descripción cargada: "Liquidación: Mensual - (v)" y "Mensual Septiembre 2026 - (v)".
 * La letra del final es el estado y no entra en la clave: cambia entre una bajada y la otra (Piano 09/2026, un legajo
 * salía (c) en el Tabulado y (v) en el Totales, con los mismos importes).
 * @returns {{ clave: string, tipo: string|null, period: string|null }} `tipo` y `period` los dice sólo el Tabulado.
 */
export function leerLiquidacion(texto) {
  const s = String(texto ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  const t = s.match(/^(.*?)\s+(\p{L}+)\s+(\d{4})\s+\((.*)\)\s*-\s*\((\w+)\)$/u);
  const period = t && mesEscrito(t[2], t[3]);
  if (period) return { clave: norm(`${t[1]} - ${t[4]}`), tipo: t[1], period };
  const u = s.match(/^(.*?)\s+(\p{L}+)\s+(\d{4})\s*-\s*\((\w+)\)$/u);
  const suelto = u && !/^liquidaci[oó]n:/i.test(s) && !/ - /.test(u[1]) && mesEscrito(u[2], u[3]);
  if (suelto) return { clave: norm(u[1]), tipo: u[1], period: suelto };
  return { clave: norm(s.replace(/^liquidaci[oó]n:\s*/i, '').replace(/\s*-\s*\(\w+\)$/, '')), tipo: null, period: null };
}

const DE_LA_FICHA = ['f. antiguedad', 'f. egreso', 'mod de contr. legajo', 'f. vto. per. prueba'];
/** Cómo se llama la fecha en cada diseño del Listado de Acreditación. */
const FECHA_DEL_LISTADO = ['fecha acreditacion', 'fecha de pago', 'f.r.pago'];
const DE_OTRO_REPORTE = /concepto|^nro$|licencia|ausencia|novedad|parentesco|familiar|vinculo/;

/** Qué reporte es: los de Ganancias por su título o sus columnas; los demás, por la primera fila que tiene una columna "Legajo". `encontrado` va al mensaje si no se reconoce. */
export function reconocerReporte(rows) {
  const desde = firstRowWithData(rows);
  const deGanancias = reconocerGanancias(rows.slice(desde));
  if (deGanancias) return { reporte: deGanancias, encontrado: [] };
  if (esFormulario572(rows.slice(desde))) return { reporte: 'formulario572', encontrado: [] };
  for (const fila of rows.slice(desde, desde + 12)) {
    const h = (fila || []).map(norm).filter(Boolean);
    const cargado = reconocerCargado(h);
    if (cargado) return { reporte: cargado, encontrado: h };
    if (!h.includes('legajo')) continue;
    const tiene = (...xs) => xs.every(x => h.includes(x));
    if (tiene('grupo', 'nro', 'concepto')) return { reporte: 'totales', encontrado: h };
    if (tiene('fecha acreditacion', 'cbu') || tiene('neto a acreditar', 'cbu')) return { reporte: 'acreditacion', encontrado: h };
    // El mismo listado bajado en grilla: los encabezados salen pegados.
    if (tiene('apellidoynombre', 'netoacreditar', 'cbancbu')) return { reporte: 'acreditacion', encontrado: h };
    if (h.some(x => /^\d+ ?- ?\S/.test(x)) && tiene('neto')) return { reporte: 'tabulado', encontrado: h };
    // El listado de acreditación con el diseño corto: sin el detalle del movimiento, con la fecha de pago.
    if (tiene('apellido y nombre', 'neto', 'cbu') && h.some(x => FECHA_DEL_LISTADO.includes(x))) return { reporte: 'acreditacion', encontrado: h };
    // El Reporte de Legajos tiene un dato que es sólo de la ficha. Uno de licencias, de familiares o de conceptos también puede traer el ingreso.
    if (tiene('f. ingreso') && h.some(x => DE_LA_FICHA.includes(x)) && !h.some(x => DE_OTRO_REPORTE.test(x))) return { reporte: 'legajos', encontrado: h };
    return { reporte: null, encontrado: h };
  }
  return { reporte: null, encontrado: [] };
}

const aIso = (v) => {
  if (v instanceof Date) return isNaN(v) ? null : v.toISOString().slice(0, 10);
  const s = String(v ?? '').trim();
  const junta = s.match(/^((?:19|20)\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])$/);   // 20261129
  if (junta) return junta.slice(1).join('-');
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

/** De qué mes es un Listado de Acreditación: el período de la mayoría de sus renglones o, si no lo trae, el de sus fechas. null si no dice. */
function mesDelListado(rows) {
  const desde = rows.findIndex(f => (f || []).some(c => norm(c) === 'legajo'));
  const enc = (rows[desde] || []).map(norm);
  const masVisto = (col, leer) => {
    const cuenta = new Map();
    for (const f of col < 0 ? [] : rows.slice(desde + 1)) { const m = leer(f?.[col]); if (m) cuenta.set(m, (cuenta.get(m) || 0) + 1); }
    return [...cuenta].sort((x, y) => y[1] - x[1])[0]?.[0] ?? null;
  };
  return masVisto(enc.findIndex(h => h === 'periodo' || h === 'prdnombre'), (v) => mesEscrito(...String(v ?? '').trim().split(/\s+/)))
    ?? masVisto(enc.findIndex(h => FECHA_DEL_LISTADO.includes(h)), (v) => aIso(v)?.slice(0, 7));
}

/** 'AAAA-MM' como se escribe acá: 'MM/AAAA'. */
export const mesTxt = (period) => period.split('-').reverse().join('/');

/**
 * Lee un archivo. Un Totales que no dice de qué mes es sale con `period: null`: lo resuelve `juntarArchivosAxton`.
 *
 * @param {{ name: string, bytes: Uint8Array }} f
 * @returns {{ nombre: string, reporte: string|null, period?: string|null, dato?: object, bytes?: Uint8Array, error?: string }}
 *   `reporte: null` = no es ninguno de los que se leen. Con `reporte` y `error`, es uno pero no se pudo leer.
 */
export function leerArchivoAxton(f) {
  let reporte = null;
  try {
    // Para saber qué es alcanza con las primeras filas: un Totales de un mes tarda varios segundos en abrirse entero.
    const wb = leerLibro(f.bytes, { type: 'array', cellDates: true, sheetRows: 40 });
    let hoja = null;
    for (const n of wb.SheetNames) {
      const r = reconocerReporte(sheetRows(wb.Sheets[n]));
      if (r.reporte || !hoja) hoja = { ...r, nombre: n };
      if (r.reporte) break;
    }
    reporte = hoja?.reporte ?? null;
    if (reporte === 'asientoSinConcepto') {
      reporte = 'asiento';
      throw new Error('es el Asiento de Sueldos sin el detalle por concepto: bajalo de nuevo con el legajo, el número de concepto y el grupo');
    }
    if (!reporte) {
      throw new Error('no es uno de los reportes que se leen ('
        + `${Object.values(REPORTES_AXTON).join(', ')}). ${hoja?.encontrado.length
          ? `Encabezados que trae: ${hoja.encontrado.slice(0, 8).join(', ')}` : 'No se encontró una columna "Legajo"'}`);
    }
    let period = null, dato = null;
    const filasDeLaHoja = () => sheetRows(leerLibro(f.bytes, { type: 'array', cellDates: true }).Sheets[hoja.nombre]);
    if (reporte === 'tabulado') { dato = readTabAxton(f.bytes); period = mesDelTabulado(dato); }
    if (reporte === 'totales') {
      dato = readTotalesConcepto(f.bytes);
      period = dato.parseMetadata.periodo || null;
      if (!dato.parsedRows.some(r => r.grupo)) throw new Error('no trae la columna "Grupo": sin ella no se sabe qué concepto suma y cuál descuenta');
    }
    if (reporte === 'legajos') dato = leerReporteLegajos(filasDeLaHoja());
    if (reporte === 'acreditacion') period = mesDelListado(filasDeLaHoja());
    if (reporte === 'conceptosGanancias') dato = leerConceptosGanancias(filasDeLaHoja());
    if (reporte === 'acumuladores') dato = leerAcumuladoresDelMes(f.bytes);
    if (reporte === 'controlGanancias') { dato = leerControlGanancias(filasDeLaHoja()); ({ period } = dato); }
    if (reporte === 'formulario572') dato = leerFormulario572(filasDeLaHoja());
    if (reporte === 'novedades') { dato = leerNovedadesAxton(filasDeLaHoja()); ({ period } = dato); }
    if (reporte === 'conceptosFijos') dato = leerConceptosFijos(filasDeLaHoja());
    if (reporte === 'asiento') { dato = leerAsientoAxton(filasDeLaHoja()); ({ period } = dato); }
    return { nombre: f.name, reporte, period, dato, ...(reporte === 'acreditacion' ? { bytes: f.bytes } : {}) };
  } catch (err) {
    return { nombre: f.name, reporte, error: `${f.name}: ${mensajeErrorSeguido(err)}` };
  }
}

/** El neto que da un Totales de Concepto: haberes menos retenciones, sin los patronales. */
const netoDelTotales = ({ parsedRows }) => parsedRows.reduce((t, r) => {
  const g = norm(r.grupo);
  return t + (/^patronal/.test(g) ? 0 : /^retenci/.test(g) ? -(r.importe || 0) : r.importe || 0);
}, 0);

/**
 * De qué mes es un Totales que no lo dice: el del único Tabulado que da el mismo neto, al centavo. Si no hay uno, o hay
 * más de uno, no se elige.
 */
function mesPorElNeto(totales, leidos) {
  const neto = netoDelTotales(totales);
  const iguales = leidos.filter(x => x.reporte === 'tabulado' && !x.error
    && Math.abs(x.dato.parsedRows.reduce((t, r) => t + (r.neto_imp || 0), 0) - neto) < 0.01);
  return neto && iguales.length === 1 ? iguales[0].period : null;
}

/**
 * Suma otro Control de Ganancias del mismo mes: hay clientes que lo bajan por liquidación (los mensuales en uno, las quincenas en
 * otro). Si repite un formulario es la misma bajada dos veces y no se suma: devuelve false.
 */
function sumarControl(ya, otro) {
  const clave = (f) => `${f.legajo}|${norm(f.liquidacion)}`;       // sin la fecha: es la de la bajada
  const estan = new Set(ya.formularios.map(clave));
  if (otro.formularios.some(f => estan.has(clave(f)))) return false;
  const legajos = new Set(ya.formularios.map(f => f.legajo));
  ya.repetidos = [...new Set([...ya.repetidos, ...otro.repetidos, ...otro.formularios.map(f => f.legajo).filter(l => legajos.has(l))])];
  ya.filas = [...ya.filas, ...otro.filas];
  ya.formularios = [...ya.formularios, ...otro.formularios];
  return true;
}

/**
 * Ordena por mes los archivos ya leídos.
 *
 * @param {object[]} archivos lo que devuelve `leerArchivoAxton`, uno por archivo
 * @returns {{ meses: { period: string, totales?: object, tabulado?: object }[], legajos: object|null,
 *             acreditacion: { nombre: string, bytes: Uint8Array }[],
 *             ganancias: { conceptosGanancias: object|null, acumuladores: object|null, formulario572: object|null, control: { [period: string]: object } },
 *             cargado: { novedades: object[], conceptosFijos: object[], asiento: object[] }, leidos: object[], errores: string[] }}
 *   Un archivo que no se reconoce o no se puede leer va a `errores` con el motivo: nunca se saltea callado.
 */
export function juntarArchivosAxton(archivos) {
  const porMes = new Map();
  const out = { meses: [], legajos: null, acreditacion: [], ganancias: { conceptosGanancias: null, acumuladores: null, formulario572: null, control: {} },
    cargado: { novedades: [], conceptosFijos: [], asiento: [] }, leidos: [], errores: [] };
  const deCadaUno = new Map();            // 'reporte|mes' → archivo ya leído
  for (const a of archivos) {
    if (a.error) { out.errores.push(a.error); continue; }
    const { nombre, reporte, dato } = a;
    const avisos = [...(dato?.parseMetadata?.avisos || dato?.avisos || [])];
    let { period } = a;
    if (reporte === 'totales' && !period) {
      period = mesPorElNeto(dato, archivos);
      if (!period) {
        out.errores.push(`${nombre}: no dice de qué mes es, ni el encabezado ni la liquidación traen el período, y no hay un único Tabulado que dé el mismo neto. Subí el Tabulado de ese mes, una sola vez.`);
        continue;
      }
      avisos.push(`${nombre}: no dice de qué mes es. Se toma como ${mesTxt(period)} porque da el mismo neto que el Tabulado de ese mes.`);
    }
    const clave = `${reporte}|${period ?? ''}`;
    if (reporte === 'controlGanancias' && out.ganancias.control[period] && sumarControl(out.ganancias.control[period], dato)) {
      out.leidos.push({ archivo: nombre, reporte, period, filas: dato.filas.length, empresa: dato.empresa, avisos });
      continue;
    }
    if (RENGLON[reporte] && deCadaUno.has(clave)) {
      const ya = out.cargado[reporte].find(x => x.period === (period ?? null)), estan = new Set(ya?.filas.map(RENGLON[reporte]));
      if (ya && !dato.filas.some(f => estan.has(RENGLON[reporte](f)))) {
        ya.filas = [...ya.filas, ...dato.filas];
        out.leidos.push({ archivo: nombre, reporte, period: period ?? null, filas: dato.filas.length, empresa: dato.empresa || null, avisos });
        continue;
      }
      out.cargado[reporte] = out.cargado[reporte].filter(x => x !== ya);
    }
    if (((period && dato) || UNO_SOLO.has(reporte) || RENGLON[reporte]) && deCadaUno.has(clave)) {
      // Tampoco se usa el que ya estaba: con uno solo de los dos se controlaría media nómina, u otro mes.
      const mes = porMes.get(period);
      if (mes) delete mes[reporte];
      if (mes && !mes.tabulado && !mes.totales) porMes.delete(period);
      if (UNO_SOLO.has(reporte)) out.ganancias[reporte] = null;
      if (reporte === 'controlGanancias') delete out.ganancias.control[period];
      out.leidos = out.leidos.filter(l => l.reporte !== reporte || l.period !== (period ?? null));
      out.errores.push(`${nombre}: hay dos ${REPORTES_AXTON[reporte]}${period ? ` de ${mesTxt(period)}` : ''} (el otro es ${deCadaUno.get(clave)}). No se suman ni se usa ninguno: dejá uno solo${reporte === 'acumuladores' ? ', el del mes que controlás' : reporte === 'controlGanancias' ? '. Si son dos liquidaciones distintas con el mismo nombre, bajá uno solo con las dos' : ''}.`);
      continue;
    }
    deCadaUno.set(clave, nombre);
    out.leidos.push({ archivo: nombre, reporte, period: period ?? null, filas: dato?.parsedRows?.length ?? dato?.filas?.length ?? null,
      empresa: dato?.parseMetadata?.empresa || dato?.empresa || null, avisos });
    if (reporte === 'acreditacion') out.acreditacion.push({ nombre, bytes: a.bytes, mes: period ?? null });
    else if (UNO_SOLO.has(reporte)) out.ganancias[reporte] = dato;
    else if (reporte === 'controlGanancias') out.ganancias.control[period] = { ...dato };
    else if (RENGLON[reporte]) out.cargado[reporte].push({ period: period ?? null, filas: dato.filas });
    else if (reporte === 'legajos') {
      // Más de uno se junta: el de altas y bajas es el mismo reporte con otro diseño.
      out.legajos = { filas: [...(out.legajos?.filas || []), ...dato.filas], columnas: [...new Set([...(out.legajos?.columnas || []), ...dato.columnas])] };
    } else {
      if (!porMes.has(period)) porMes.set(period, { period });
      porMes.get(period)[reporte] = dato;
    }
  }
  out.meses = [...porMes.values()].sort((a, b) => a.period.localeCompare(b.period));
  return out;
}

/**
 * Las empresas distintas que nombran los reportes. Cada reporte la escribe a su manera («S.R.L.» o «SRL», con el código corto
 * del cliente al final o sin él): si un nombre está contenido en el otro es la misma.
 * @param {{ empresa: string|null }[]} leidos
 * @returns {string[]}
 */
export function empresasDe(leidos) {
  const clave = (e) => ` ${norm(e).replace(/\./g, '').replace(/[^a-z0-9]+/g, ' ').trim().replace(/\b([a-z]) (?=[a-z]\b)/g, '$1')} `;
  const out = [];
  for (const e of leidos.map(l => l.empresa).filter(Boolean)) {
    const i = out.findIndex(o => clave(o).includes(clave(e)) || clave(e).includes(clave(o)));
    if (i < 0) out.push(e); else if (e.length > out[i].length) out[i] = e;
  }
  return out;
}

/** Lee la carpeta entera de una vez (el script y los tests; la pantalla lee de a uno para mostrar por dónde va). */
export const leerCarpetaAxton = (files) => juntarArchivosAxton(files.map(leerArchivoAxton));
