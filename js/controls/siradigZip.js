// siradigZip.js — Los ZIP del F.572 cargados como archivo del período, ya leídos
//
// Lo usan SIRADIG y Cargas de familia (`meta4PaqueteFiscal.js`) y el recálculo de Ganancias (`gananciasImpuesto.js`): los tres
// tienen que elegir la misma presentación de cada empleado.

import { readSiradigZip, choosePresentations, totalByType, totalOtherJobs } from '../parsers/siradigXmlParser.js';
import { RUBROS_SIRADIG, OTROS_EMPLEOS, PARENTESCOS_ARCA, NOMBRE_CATEGORIA } from './siradigArca.js';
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
  const todas = [], errores = [], bajadas = [];
  let leidos = 0, xmls = 0, otroAnio = 0, sinFecha = 0;
  for (const a of lista) {
    let z;
    try { z = readSiradigZip(a.bytes); }
    catch (err) { errores.push(`${a.nombre}: ${mensajeErrorSeguido(err)}`); continue; }
    leidos++;
    xmls += z.files;
    if (!z.downloadDate) sinFecha++;
    for (const e of z.errors) errores.push(`${a.nombre} › ${e}`);
    const delAnio = z.presentations.filter(pr => pr.year === null || pr.year === anio);
    otroAnio += z.presentations.length - delAnio.length;
    todas.push(...delAnio);
    if (z.downloadDate && delAnio.length) bajadas.push({ fecha: z.downloadDate, presentaciones: delAnio });
  }
  const { byCuil, duplicates } = choosePresentations(todas);
  const out = { porCuil: byCuil, duplicados: duplicates, errores, leidos, xmls, otroAnio, sinFecha, anterior: bajadaAnterior(bajadas) };
  porAnio.set(anio, out);
  return out;
}

/** Dos ZIP bajados con menos días que éstos son de la misma liquidación (una bajada de cada empresa, o una repetida). */
const DIAS_ENTRE_MESES = 10;
const dias = (desde, hasta) => (Date.parse(hasta) - Date.parse(desde)) / 86400000;

/**
 * La bajada del mes anterior entre los ZIP cargados: la última que se hizo al menos diez días antes que la más nueva. No
 * se pregunta cuál es cuál, porque la fecha está en el ZIP. null si no hay ninguna, o si los ZIP no dicen su fecha.
 *
 * @returns {{ fecha: string, hasta: string, porCuil: Map<string, object> }|null}
 */
function bajadaAnterior(bajadas) {
  const hasta = bajadas.map(b => b.fecha).sort().pop();
  const viejas = bajadas.filter(b => dias(b.fecha, hasta) >= DIAS_ENTRE_MESES);
  if (!viejas.length) return null;
  // De una copia: `choosePresentations` le anota el aviso de «dos XML» a la presentación, y ésta es la misma que usa el cruce.
  const { byCuil } = choosePresentations(viejas.flatMap(b => b.presentaciones).map(pr => ({ ...pr, notices: [] })));
  return { fecha: viejas.map(b => b.fecha).sort().pop(), hasta, porCuil: byCuil };
}

const round2 = (v) => Math.round(v * 100) / 100;
const plata = (v) => (v || 0).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const deCuanto = (nombre, a, b) => (!a ? `agregó ${nombre} por ${plata(b)}` : !b ? `sacó ${nombre}, que era de ${plata(a)}` : `${nombre} pasó de ${plata(a)} a ${plata(b)}`);
const minuscula = (t) => (/^[A-ZÁÉÍÓÚ][a-záéíóú]/.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t);
const cargaTxt = (c) => {
  const def = PARENTESCOS_ARCA[String(c.relationship ?? '').trim()];
  return `${NOMBRE_CATEGORIA[def?.categoria] || minuscula(def?.nombre || `parentesco ${c.relationship ?? 'sin código'}`)}, meses ${c.monthFrom ?? '?'} a ${c.monthTo ?? '?'}, ${c.percentage ?? 100} %`;
};

/**
 * Qué cambió un empleado entre dos presentaciones del F.572, en castellano: cada deducción (total del año), las cargas de
 * familia y los otros empleos. Lista vacía si declaró lo mismo.
 */
export function cambiosEntrePresentaciones(antes, ahora) {
  if (antes.section !== ahora.section) return [ahora.section === 'B' ? 'pasó a elegir a otro empleador como agente de retención' : 'pasó a elegir a este empleador como agente de retención'];
  const out = [];
  const comparar = (a, b, nombre) => { if (round2((b || 0) - (a || 0))) out.push(deCuanto(nombre, a, b)); };
  const da = totalByType(antes), db = totalByType(ahora);
  for (const tipo of new Set([...Object.keys(da), ...Object.keys(db)])) comparar(da[tipo], db[tipo], minuscula(RUBROS_SIRADIG[tipo]?.nombre || `deducción tipo ${tipo}`));
  const ea = totalOtherJobs(antes), eb = totalOtherJobs(ahora);
  for (const o of OTROS_EMPLEOS) comparar(ea[o.xml], eb[o.xml], `otros empleos, ${o.nombre}`);
  // Las cargas se emparejan por documento o fecha de nacimiento; la que no tiene ninguno, sólo con una idéntica.
  const clave = (c) => c.document || c.birthDate || null;
  const quedan = [...antes.dependents];
  for (const c of ahora.dependents) {
    const i = quedan.findIndex(q => (clave(c) ? clave(q) === clave(c) : !clave(q) && cargaTxt(q) === cargaTxt(c)));
    if (i < 0) { out.push(`agregó una carga de familia (${cargaTxt(c)})`); continue; }
    const [q] = quedan.splice(i, 1);
    if (cargaTxt(q) !== cargaTxt(c)) out.push(`cambió una carga de familia (de ${cargaTxt(q)} a ${cargaTxt(c)})`);
  }
  for (const q of quedan) out.push(`sacó una carga de familia (${cargaTxt(q)})`);
  return out;
}
