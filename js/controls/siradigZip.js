// siradigZip.js — Los ZIP del F.572 cargados como archivo del período, ya leídos
//
// Lo usan SIRADIG y Cargas de familia (`meta4PaqueteFiscal.js`) y el recálculo de Ganancias (`gananciasImpuesto.js`): los tres
// tienen que elegir la misma presentación de cada empleado.

import { readSiradigZip, choosePresentations } from '../parsers/siradigXmlParser.js';
import { mensajeErrorSeguido } from '../utils/mensajeError.js';

const cacheZips = new WeakMap();

/**
 * Lee los ZIP del F.572 cargados como archivo del período y elige una
 * presentación por CUIL (la de número más alto, juntando todos los ZIP). Sólo
 * las del año controlado. Se arma una vez por lista de archivos y año.
 */
export function presentacionesDelZip(archivos, anio) {
  const lista = archivos || [];
  if (!cacheZips.has(lista)) cacheZips.set(lista, new Map());
  const porAnio = cacheZips.get(lista);
  if (porAnio.has(anio)) return porAnio.get(anio);
  const todas = [], errores = [];
  let leidos = 0, xmls = 0, otroAnio = 0, sinFecha = 0;
  for (const a of lista) {
    let z;
    try { z = readSiradigZip(a.bytes); }
    catch (err) { errores.push(`${a.nombre}: ${mensajeErrorSeguido(err)}`); continue; }
    leidos++;
    xmls += z.files;
    if (!z.downloadDate) sinFecha++;
    for (const e of z.errors) errores.push(`${a.nombre} › ${e}`);
    for (const pr of z.presentations) {
      if (pr.year !== null && pr.year !== anio) { otroAnio++; continue; }
      todas.push(pr);
    }
  }
  const { byCuil, duplicates } = choosePresentations(todas);
  const out = { porCuil: byCuil, duplicados: duplicates, errores, leidos, xmls, otroAnio, sinFecha };
  porAnio.set(anio, out);
  return out;
}
