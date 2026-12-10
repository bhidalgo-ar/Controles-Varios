// axtonMaestroParser.js — Las tablas maestras de Axton que dan el código de una
// dimensión por su nombre: "Sector Interno" (código de función) y
// "Calificación Profesional" (código de departamento). Las usa el Asiento Piano
// para completar ID_FU y DEPTO de cada línea de resultado.
//
// Cómo baja Axton estas tablas (verificado con las dos de un cliente real,
// noviembre 2026): una fila de título, una vacía y el encabezado en la tercera,
// con una columna de nombre que termina en "Nom" (`SecNom`, `CProNom`) y tres
// columnas "Reducido1..3". El código **no está siempre en la misma**: en Sector
// Interno viene en Reducido2 y en Calificación Profesional en Reducido1 (la otra
// trae una sigla de texto). Por eso no se elige por posición sino por contenido:
// la columna "Reducido" cuyos valores son todos números. Si hay más de una así,
// gana la que tiene más valores; si no hay ninguna, se corta con un error —
// adivinar el código de función de un asiento es un número coherente y mal.
//
// Trabaja sobre la matriz de celdas (AOA) y no sobre el archivo, para que corra
// igual en el navegador (SheetJS arma la matriz) y en los tests de Node.

/** Normaliza un encabezado o un nombre: sin acentos, minúscula, espacios simples. */
export function normMaestro(s) {
  return String(s ?? '')
    .replace(/ /g, ' ')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

const vacia = (v) => v === null || v === undefined || String(v).trim() === '';

/** "4", 4, "4.0" → "4". Cualquier otra cosa, tal cual. */
function codigoComoTexto(v) {
  if (vacia(v)) return '';
  if (typeof v === 'number') return String(Math.round(v));
  return String(v).trim().replace(/\.0+$/, '');
}

/**
 * @param {Array<Array<*>>} aoa      - la primera hoja de la tabla, como matriz
 * @param {string}          etiqueta - "Sector Interno" / "Calificación Profesional", para los mensajes
 * @returns {{ codigos: { nombre: string, codigo: string }[], columnaCodigo: string }}
 * @throws {Error} si el archivo no tiene la forma esperada
 */
export function parseMaestroAxton(aoa, etiqueta) {
  let filaEnc = -1;
  let colNombre = -1;
  for (let i = 0; i < Math.min(aoa.length, 20); i++) {
    const fila = (aoa[i] || []).map(normMaestro);
    const j = fila.findIndex(h => /nom$/.test(h.replace(/ /g, '')) && h.length <= 12);
    if (j >= 0 && fila.some(h => h.startsWith('reducido'))) { filaEnc = i; colNombre = j; break; }
  }
  if (filaEnc < 0) {
    throw new Error(
      `No reconozco el archivo como la tabla de ${etiqueta} de Axton: busco una columna que termine en `
      + '"Nom" (como "SecNom" o "CProNom") y columnas "Reducido".'
    );
  }

  const encabezado = (aoa[filaEnc] || []).map(normMaestro);
  const cuerpo = aoa.slice(filaEnc + 1).filter(f => f && !vacia(f[colNombre]));
  if (cuerpo.length === 0) {
    throw new Error(`La tabla de ${etiqueta} no trae ninguna fila debajo del encabezado.`);
  }

  let mejor = -1;
  let mejorCantidad = -1;
  encabezado.forEach((h, j) => {
    if (!h.startsWith('reducido')) return;
    const valores = cuerpo.map(f => f[j]).filter(v => !vacia(v));
    if (valores.length === 0) return;
    const todosNumeros = valores.every(v => /^\d+$/.test(codigoComoTexto(v)));
    if (todosNumeros && valores.length > mejorCantidad) { mejor = j; mejorCantidad = valores.length; }
  });
  if (mejor < 0) {
    throw new Error(
      `En la tabla de ${etiqueta} no encontré una columna "Reducido" con códigos numéricos. `
      + 'Verificá que sea el archivo que baja Axton, sin editar.'
    );
  }

  const codigos = cuerpo.map(f => ({
    nombre: String(f[colNombre]).trim(),
    codigo: codigoComoTexto(f[mejor]),
  }));
  // Un mismo nombre con dos códigos no se resuelve eligiendo uno: el asiento
  // saldría con una función o un departamento adivinado.
  const vistos = new Map();
  for (const c of codigos) {
    const k = normMaestro(c.nombre);
    if (vistos.has(k) && vistos.get(k) !== c.codigo) {
      throw new Error(
        `En la tabla de ${etiqueta}, "${c.nombre}" aparece dos veces con códigos distintos `
        + `(${vistos.get(k)} y ${c.codigo}). Corregilo en Axton y volvé a bajar la tabla.`
      );
    }
    vistos.set(k, c.codigo);
  }
  return { codigos, columnaCodigo: String(aoa[filaEnc][mejor] ?? '').trim() };
}

/* global XLSX */
import { leerLibro } from '../utils/leerExcel.js';
/**
 * Lee el archivo de la tabla (el .xlsx o .xls que baja Axton) con SheetJS y lo
 * pasa por `parseMaestroAxton`. Primera hoja: Axton baja una sola.
 *
 * @param {ArrayBuffer} arrayBuffer
 * @param {string}      etiqueta
 */
export function readMaestroAxton(arrayBuffer, etiqueta) {
  const wb = leerLibro(arrayBuffer, { type: 'array', cellDates: false });
  const ws = wb.Sheets[wb.SheetNames[0]];
  if (!ws) throw new Error(`El archivo de ${etiqueta} no tiene ninguna hoja.`);
  const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: true });
  return parseMaestroAxton(aoa, etiqueta);
}
