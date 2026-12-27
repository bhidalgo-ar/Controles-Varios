// abrirZip.js — Lo que se sube en un ZIP entra como si se hubiera soltado suelto (D-215)
//
// `abrirZips` recibe lo que el analista eligió y devuelve la misma lista con cada ZIP reemplazado por los archivos que
// trae, también los de un ZIP adentro de otro. Lo usan todas las pantallas que reciben archivos.
//
// La excepción es el ZIP del F.572 que se baja de ARCA: los controles lo leen entero (la fecha de bajada está en el
// ZIP), así que sigue como ZIP. Después de pasar por acá, un .zip que queda en la lista es siempre ése.
//
// Se lee de a pedazos (`Blob.slice`) y descomprime el navegador: un acumulado grande no pasa entero por la memoria.
// Los ZIP que arma OneDrive vienen en el formato para archivos grandes (ZIP64) aunque pesen poco, por eso se lee.

import { mensajeErrorSeguido } from './mensajeError.js';

const ES_ZIP = /\.zip$/i;
// Lo que agregan la Mac y Windows, y los temporales que deja un Excel abierto.
const DEL_SISTEMA = /(^|\/)(__MACOSX\/|\.|~\$|Thumbs\.db$|desktop\.ini$)/i;
const NIVELES = 3;

// El ZIP del Explorador de Windows escribe los acentos con la tabla de DOS y no lo avisa.
const DOS = { 0x80: 'Ç', 0x81: 'ü', 0x82: 'é', 0x87: 'ç', 0x90: 'É', 0x9A: 'Ü', 0xA0: 'á', 0xA1: 'í', 0xA2: 'ó', 0xA3: 'ú', 0xA4: 'ñ', 0xA5: 'Ñ',
  0xA6: 'ª', 0xA7: 'º', 0xB5: 'Á', 0xD6: 'Í', 0xE0: 'Ó', 0xE9: 'Ú', 0xF8: '°' };
function leerNombre(bytes) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { return [...bytes].map(b => (b < 0x80 ? String.fromCharCode(b) : DOS[b] || '_')).join(''); }
}

const vista = async (blob, desde, hasta) => new DataView(await blob.slice(desde, hasta).arrayBuffer());
const NO_ES = 'no se pudo abrir: el ZIP está dañado o se cortó al bajarlo. Volvé a bajarlo';

/** Dónde está el índice del ZIP y cuántos archivos dice tener. */
async function ubicarIndice(zip) {
  const base = Math.max(0, zip.size - 65557);
  const cola = await vista(zip, base, zip.size);
  let i = cola.byteLength - 22;
  // El índice cierra el archivo, con un comentario atrás que dice su largo: la marca sola puede estar adentro del comentario.
  while (i >= 0 && !(cola.getUint32(i, true) === 0x06054b50 && i + 22 + cola.getUint16(i + 20, true) === cola.byteLength)) i--;
  if (i < 0) throw new Error(NO_ES);
  let cuantos = cola.getUint16(i + 10, true), largo = cola.getUint32(i + 12, true), desde = cola.getUint32(i + 16, true);
  if ((cuantos === 0xFFFF || largo === 0xFFFFFFFF || desde === 0xFFFFFFFF) && i >= 20 && cola.getUint32(i - 20, true) === 0x07064b50) {
    const en = Number(cola.getBigUint64(i - 12, true));
    const z = await vista(zip, en, en + 56);
    if (z.byteLength < 56 || z.getUint32(0, true) !== 0x06064b50) throw new Error(NO_ES);
    cuantos = Number(z.getBigUint64(32, true)); largo = Number(z.getBigUint64(40, true)); desde = Number(z.getBigUint64(48, true));
  }
  return { cuantos, largo, desde };
}

/** Los archivos que trae un ZIP, sin descomprimir: ruta, tamaños y dónde empieza cada uno. */
async function leerIndice(zip) {
  const { cuantos, largo, desde } = await ubicarIndice(zip);
  const v = await vista(zip, desde, desde + largo);
  const out = [];
  let p = 0;
  for (let n = 0; n < cuantos; n++) {
    if (p + 46 > v.byteLength || v.getUint32(p, true) !== 0x02014b50) throw new Error(NO_ES);
    const nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true);
    const e = {
      conClave: !!(v.getUint16(p + 8, true) & 1), metodo: v.getUint16(p + 10, true),
      comprimido: v.getUint32(p + 20, true), tamano: v.getUint32(p + 24, true), inicio: v.getUint32(p + 42, true),
      ruta: leerNombre(new Uint8Array(v.buffer, v.byteOffset + p + 46, nl)).replace(/\\/g, '/').replace(/^(\.?\/)+/, ''),
    };
    // En ZIP64 los valores que no entran en 32 bits van en un campo aparte, en este orden y sólo los que faltan.
    for (let x = p + 46 + nl, fin = x + xl; x + 4 <= fin; x += 4 + v.getUint16(x + 2, true)) {
      if (v.getUint16(x, true) !== 1) continue;
      let q = x + 4;
      for (const k of ['tamano', 'comprimido', 'inicio']) if (e[k] === 0xFFFFFFFF) { e[k] = Number(v.getBigUint64(q, true)); q += 8; }
    }
    p += 46 + nl + xl + cl;
    if (!e.ruta.endsWith('/') && !DEL_SISTEMA.test(e.ruta)) out.push(e);
  }
  return out;
}

async function descomprimir(zip, e) {
  if (e.conClave) throw new Error('tiene contraseña. Abrilo en la computadora y subí lo de adentro');
  const cab = await vista(zip, e.inicio, e.inicio + 30);
  if (cab.byteLength < 30 || cab.getUint32(0, true) !== 0x04034b50) throw new Error(NO_ES);
  const desde = e.inicio + 30 + cab.getUint16(26, true) + cab.getUint16(28, true);
  const datos = zip.slice(desde, desde + e.comprimido);
  let blob = datos;
  if (e.metodo === 8) {
    if (typeof DecompressionStream === 'undefined') throw new Error('este navegador no puede abrir un ZIP. Actualizalo, o descomprimilo y subí lo de adentro');
    try { blob = await new Response(datos.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob(); }
    catch { throw new Error(NO_ES); }
  } else if (e.metodo !== 0) throw new Error('está comprimido de una forma que la app no lee. Armalo de nuevo como ZIP común');
  if (blob.size !== e.tamano) throw new Error(NO_ES);
  return blob;
}

const esPresentacion = async (blob) => /<(\w+:)?presentacion[\s>]/.test(await blob.slice(0, 2000).text());

async function abrirUno(zip, nivel, onProgress) {
  const files = [], errores = [];
  const entradas = await leerIndice(zip);
  if (!entradas.length) throw new Error('está vacío');
  // Sin carpeta adentro, el nombre del ZIP hace de carpeta: OneDrive lo llama como a la carpeta que se bajó.
  const carpeta = zip.name.replace(ES_ZIP, '').replace(/ ?\(\d+\)$/, '');
  let esDeArca = false;
  for (const e of entradas) {
    const nombre = e.ruta.split('/').pop();
    if (esDeArca && /\.xml$/i.test(nombre)) continue;
    onProgress?.(nombre);
    const blob = await descomprimir(zip, e);
    if (/\.xml$/i.test(nombre) && await esPresentacion(blob)) { esDeArca = true; files.push(zip); continue; }
    const file = new File([blob], nombre);
    Object.defineProperty(file, 'webkitRelativePath', { value: `${carpeta}/${e.ruta}`, configurable: true });
    if (!ES_ZIP.test(nombre)) { files.push(file); continue; }
    if (nivel >= NIVELES) { errores.push(`${nombre}: hay demasiados ZIP uno adentro del otro. Subilo aparte.`); continue; }
    const r = await abrirSinCortar(file, nivel + 1, onProgress);
    files.push(...r.files);
    errores.push(...r.errores);
  }
  return { files, errores };
}

/** Un ZIP que no se puede abrir se dice y no frena a los demás. De ése no entra nada: un paquete a medias no se controla. */
async function abrirSinCortar(zip, nivel, onProgress) {
  try { return await abrirUno(zip, nivel, onProgress); }
  catch (err) { return { files: [], errores: [`${zip.name}: ${mensajeErrorSeguido(err)}`] }; }
}

/**
 * @param {Iterable<File>} elegidos lo que se soltó o se eligió
 * @param {{ onProgress?: (nombre: string) => void }} [opciones]
 * @returns {Promise<{ files: File[], errores: string[] }>} `errores`: los ZIP que no se pudieron abrir, en castellano
 */
export async function abrirZips(elegidos, { onProgress } = {}) {
  const files = [], errores = [];
  for (const f of elegidos) {
    if (!ES_ZIP.test(f.name)) { files.push(f); continue; }
    const r = await abrirSinCortar(f, 1, onProgress);
    files.push(...r.files);
    errores.push(...r.errores);
  }
  return { files, errores };
}

export const hayZip = (files) => [...files].some(f => ES_ZIP.test(f.name));
