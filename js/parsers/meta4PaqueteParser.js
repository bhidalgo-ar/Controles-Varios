// meta4PaqueteParser.js — Leer el paquete de extracción de Meta4
//
// El paquete lo deja el portero de extracciones (fuera de este repo,
// `extraer_paquete.py` en la carpeta de Migraciones): una carpeta con un CSV por
// tabla de Meta4, separado por `;`, en UTF-8 con BOM, más un `resumen.json` con
// el cliente, el período, la empresa, cuántos meses de acumulado trae y los
// errores de la bajada. Ver specs/importador-paquete-meta4.md.
//
// Acá sólo se LEE: texto → filas. Qué control puede correr con lo que llegó lo
// decide `js/controls/meta4Paquete.js`.
//
// **Los importes del CSV no pasan por `toNum()`, y es a propósito.** El CSV lo
// escribe Python (`str(Decimal)`): punto decimal, sin separador de miles
// ("1234.5600", "150.000"). `toNum()` está pensado para lo que escribe una
// persona o un Excel en es-AR, y lee "150.000" como ciento cincuenta mil. Acá el
// formato es de máquina y fijo, así que se lee con `numPaquete()`, que no
// adivina: vacío es `null` (no hay dato), y algo que no es un número de punto
// decimal también es `null` y se cuenta como celda ilegible.

/**
 * Las tablas que la app sabe usar, con las columnas que cada una TIENE que
 * traer. Es la forma mínima: si falta una, el control que la usa no corre y la
 * pantalla dice cuál falta (un default silencioso es un bug). El paquete puede
 * traer más columnas y más tablas; las de más se ignoran.
 */
export const PAQUETE_TABLAS = {
  acumulado_largo: {
    label: 'Acumulado largo (importes por legajo, pago y columna)',
    columnas: ['legajo', 'fec_pago', 'fec_imputacion', 'columna', 'valor'],
  },
  rl_columnas: {
    label: 'Columnas del acumulado largo',
    columnas: ['tabla', 'columna'],
  },
  conceptos: {
    label: 'Catálogo de conceptos',
    columnas: ['ID_CONCEPTO', 'NOMBRE_LARGO', 'N_ACUMULADO'],
  },
  totales: {
    label: 'Totales de la liquidación',
    columnas: ['ID_TOTAL', 'N_TOTAL'],
  },
  normas: {
    label: 'Normas de cálculo (qué concepto suma a qué total)',
    columnas: ['ID_CONCEPTO', 'SALIDA_TOTAL', 'ID_TOTAL'],
  },
  hist_empresas: {
    label: 'Historia de empresas por legajo',
    columnas: ['ID_EMPLEADO', 'FEC_INICIO', 'FEC_FIN', 'ID_EMPRESA'],
  },
  fases_alta: {
    label: 'Altas y bajas',
    columnas: ['ID_EMPLEADO', 'FEC_ALTA_EMPLEADO', 'FEC_BAJA'],
  },
  datos_pago: {
    label: 'Datos de pago (banco, CBU, forma de pago)',
    columnas: ['ID_EMPLEADO', 'ID_DATO_PAGO', 'FEC_INICIO', 'FEC_FIN', 'ID_FORMA_PAGO', 'CBU'],
  },
  formas_pago: {
    label: 'Formas de pago',
    columnas: ['ID_FORMA_PAGO', 'N_FORMA_PAGO'],
  },
  val_sociedad: {
    label: 'Parámetros por sociedad (tope, mínimo, deducciones)',
    columnas: ['ID_SOCIEDAD', 'ID_CONCEPTO', 'NOMBRE_LARGO', 'FEC_INICIO', 'FEC_FIN', 'VALOR'],
  },
};

/** Nombre del archivo → tabla del paquete. El nombre es la semilla (como las `siglas`). */
export function tablaDeArchivo(fileName) {
  const base = String(fileName || '').split(/[\\/]/).pop().toLowerCase();
  if (base === 'resumen.json') return 'resumen';
  const m = base.match(/^(.+)\.csv$/);
  return m ? m[1] : null;
}

/**
 * Un CSV separado por `;` → `{ headers, rows }`. Respeta comillas (el campo
 * puede traer `;` o saltos de línea adentro y entonces viene entre comillas, con
 * las comillas internas duplicadas: es lo que escribe `csv.writer` de Python).
 *
 * @param {string} text
 * @returns {{ headers: string[], rows: object[] }}
 */
export function parseCsvPaquete(text) {
  let s = String(text ?? '');
  if (s.charCodeAt(0) === 0xFEFF) s = s.slice(1);
  const records = [];
  let field = '';
  let record = [];
  let inQuotes = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inQuotes) {
      if (ch === '"') {
        if (s[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') { inQuotes = true; continue; }
    if (ch === ';') { record.push(field); field = ''; continue; }
    if (ch === '\r') continue;
    if (ch === '\n') {
      record.push(field);
      records.push(record);
      record = []; field = '';
      continue;
    }
    field += ch;
  }
  if (field !== '' || record.length) { record.push(field); records.push(record); }

  const nonEmpty = records.filter(r => !(r.length === 1 && r[0] === ''));
  if (nonEmpty.length === 0) return { headers: [], rows: [] };
  const headers = nonEmpty[0].map(h => h.trim());
  const rows = nonEmpty.slice(1).map(r => {
    const o = {};
    headers.forEach((h, j) => { o[h] = r[j] ?? ''; });
    return o;
  });
  return { headers, rows };
}

/**
 * Las columnas obligatorias de una tabla que no vinieron. Vacío = la forma
 * está bien. Compara sin mayúsculas: el portero escribe las de Meta4 en
 * mayúscula y las armadas por él en minúscula, y eso no es un error.
 */
export function columnasFaltantes(tabla, headers) {
  const def = PAQUETE_TABLAS[tabla];
  if (!def) return [];
  const tiene = new Set((headers || []).map(h => String(h).trim().toUpperCase()));
  return def.columnas.filter(c => !tiene.has(c.toUpperCase()));
}

/** Número del CSV del paquete (punto decimal, sin miles). Vacío o ilegible → null. */
export function numPaquete(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = String(v).trim();
  if (s === '') return null;
  if (!/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** '2026-11-25 00:00:00' o '2026-11-25' → '2026-11-25'. Vacío → null. */
export function fechaPaquete(v) {
  const s = String(v ?? '').trim();
  if (!s) return null;
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

/**
 * `resumen.json` → lo que la pantalla usa. Tolera que falte un campo; lo que no
 * tolera es que no sea JSON (eso lo informa quien llama).
 */
export function leerResumen(text) {
  const r = JSON.parse(String(text).replace(/^﻿/, ''));
  const periodo = String(r.periodo ?? '');
  return {
    cliente: r.cliente ?? null,
    // El portero escribe AAAAMM; la app usa AAAA-MM.
    period: /^\d{6}$/.test(periodo) ? `${periodo.slice(0, 4)}-${periodo.slice(4)}` : (periodo || null),
    empresa: r.empresa ?? null,
    mesesAcumulado: Number.isFinite(Number(r.meses_acumulado)) ? Number(r.meses_acumulado) : null,
    tablas: Array.isArray(r.tablas) ? r.tablas : [],
    errores: Array.isArray(r.errores) ? r.errores : [],
  };
}

const normTxt = (x) => String(x ?? '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Z0-9]/g, '');

/**
 * Lee la lista de archivos soltados y arma la carga: tablas reconocidas,
 * columnas que faltan, resumen.json y lo que no se pudo leer.
 *
 * @param {{ name: string, text: () => Promise<string> }[]} files
 */
export async function leerCarga(files) {
  const carga = {
    tablas: {}, headers: {}, faltantesPorTabla: {}, resumen: null,
    ignorados: [], errores: [], carpeta: null,
  };
  for (const f of files) {
    const rel = f.webkitRelativePath || f.name;
    if (!carga.carpeta && rel.includes('/')) carga.carpeta = rel.split('/').slice(-2, -1)[0];
    const tabla = tablaDeArchivo(f.name);
    if (!tabla) { carga.ignorados.push(f.name); continue; }
    let text;
    try { text = await f.text(); }
    catch (err) { carga.errores.push(`No se pudo leer ${f.name}: ${err.message}`); continue; }
    if (tabla === 'resumen') {
      try { carga.resumen = leerResumen(text); }
      catch { carga.errores.push('resumen.json no es un JSON válido: el paquete puede haber quedado a medio escribir.'); }
      continue;
    }
    const { headers, rows } = parseCsvPaquete(text);
    if (headers.length === 0) { carga.errores.push(`${f.name} está vacío.`); continue; }
    // La validación de columnas no distingue mayúsculas, así que las filas
    // tampoco: cada columna obligatoria queda con el nombre de PAQUETE_TABLAS,
    // que es como la leen los controles (si no, `fec_baja` pasaría la
    // validación y el control leería `FEC_BAJA` vacío).
    const canon = new Map((PAQUETE_TABLAS[tabla]?.columnas || []).map(c => [c.toUpperCase(), c]));
    const renombrar = headers.some(h => canon.has(h.toUpperCase()) && canon.get(h.toUpperCase()) !== h);
    carga.tablas[tabla] = renombrar
      ? rows.map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [canon.get(k.toUpperCase()) || k, v])))
      : rows;
    carga.headers[tabla] = headers;
    const faltan = columnasFaltantes(tabla, headers);
    if (faltan.length) carga.faltantesPorTabla[tabla] = faltan;
  }
  return carga;
}

/** ¿El cliente de resumen.json es el cliente elegido? null = no se puede saber. */
export function clienteCoincide(resumenCliente, client) {
  const r = normTxt(resumenCliente);
  if (!r) return null;
  const candidatos = [client?.code, client?.name].map(normTxt).filter(Boolean);
  return candidatos.some(c => c === r || c.includes(r) || r.includes(c));
}
