// repartirArchivos.js — De todos los archivos que se sueltan juntos, cuál va en cada casillero (D-165)
//
// Un archivo se entrega solo cuando su nombre lo dice y hay un único casillero posible. Con cualquier otra
// cosa —el nombre no dice nada, lo dice de dos reportes a la vez, hay dos Tabulados en pantalla, el casillero
// ya tiene un archivo— se pregunta. Un archivo puesto en el casillero equivocado corre igual y da números
// coherentes: no lo detecta nadie.

import { MES_Y_ANIO, periodoDelNombre } from '../utils/dates.js';
import { anteriorDe, esDeOtroReporte, isAcceptedFile, nameMatchesSiglas, reporteDe, siglasAjenasFor, siglasFor, siglasFuertesFor } from './fileTypes.js';

const dice = (file, siglas) => siglas.length > 0 && nameMatchesSiglas(file.name, siglas);
// Una planilla de trabajo que compara dos reportes lleva el nombre de los dos y no es ninguno.
const DE_UN_CRUCE = ['VS', 'CRUCE', 'DIFERENCIAS', 'COMPARATIVO'];
const lleva = (hueco, file) => dice(file, siglasFuertesFor(hueco.fileType)) && !dice(file, [...siglasAjenasFor(hueco.fileType), ...DE_UN_CRUCE]);

// Lo que cambia de un mes a otro: el mes con su año (o los dos meses de «mes 04-06»), la marca del export, y la versión pegada a eso.
const FECHA = new RegExp(`(?:${MES_Y_ANIO.numeros}|${MES_Y_ANIO.alReves}|${MES_Y_ANIO.escrito}|(?<=\\bmes )\\d\\d[-./]\\d\\d(?!\\d)(?![-_./]\\d)|\\d{8}[._]\\d{4,}(?:[._]\\d+)?|\\d{12,})(?:[ _-]*v\\d+(?![a-z0-9]))?`, 'g');
const MES_SOLO = /(?<![a-z])(enero|febrero|marzo|abril|mayo|junio|julio|agosto|sep?tiembre|octubre|noviembre|diciembre)(?![a-z])/g;

/**
 * El nombre sin la fecha: «01 empresa mes 04-06 v3» y «01 empresa mes 05-06» son el mismo archivo. Cualquier otro número
 * queda, porque puede ser la empresa: ante la duda el nombre no coincide y se vuelve a preguntar. `''` si no queda nada propio.
 */
export function nombreSinFecha(name) {
  const plano = String(name ?? '').replace(/\.[^.]+$/, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(FECHA, ' ').replace(MES_SOLO, ' ').replace(/[^a-z0-9]+/g, ' ').trim().toUpperCase();
  return /[A-Z]{3,}/.test(plano) ? plano : '';
}

const sinQuincena = (nombre) => nombre.replace(/\b[12] ?(ERA|RA|DA|A)? ?(Q|QUINC|QUINCENA)\b/g, ' ').replace(/ +/g, ' ').trim();
const mesSiguiente = (period) => { const [a, m] = period.split('-').map(Number); return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, '0')}`; };
/** ¿`b` es el mes que sigue a `a`, o la quincena que le sigue? */
const esElSiguiente = (a, b) => {
  if (!a.quincena !== !b.quincena) return false;
  if (!a.quincena) return b.period === mesSiguiente(a.period);
  return a.quincena === 1 ? b.quincena === 2 && b.period === a.period : b.quincena === 1 && b.period === mesSiguiente(a.period);
};

/** ¿Es `anterior` el lugar del mes pasado de lo que pide `ahora`? */
const esElAnteriorDe = (anterior, ahora) => anteriorDe(anterior.fileType) === ahora.fileType;

/**
 * El mismo archivo de dos meses (o quincenas) seguidos para «el de ahora» y «el anterior»: el más viejo es el anterior.
 * Tienen que llamarse igual salvo la fecha: «Tabulado ajuste 10-2026» o el de otra empresa no son el mes pasado de nadie.
 */
function porFecha(preguntas, huecos) {
  const hueco = (id) => huecos.find(h => h.id === id);
  const partes = (p) => {
    const antes = p.candidatos.filter(id => anteriorDe(hueco(id).fileType));
    const ahora = p.candidatos.filter(id => !antes.includes(id));
    const sonElMismo = antes.length > 0 && ahora.length > 0 && antes.every(a => ahora.every(b => esElAnteriorDe(hueco(a), hueco(b))));
    return p.motivo === 'varios' && sonElMismo && p.candidatos.every(id => !hueco(id).ocupado) ? { antes, ahora } : null;
  };
  const dos = preguntas.filter(partes);
  if (dos.length !== 2) return null;
  const [a, b] = dos.map(p => {
    const dice = periodoDelNombre(p.file.name), nombre = nombreSinFecha(p.file.name);
    return { p, ...partes(p), dice, nombre: dice?.quincena ? sinQuincena(nombre) : nombre };
  });
  if (!a.dice || !b.dice || a.nombre !== b.nombre) return null;
  // «Tabulado segunda quincena 10-2026»: nombra una quincena y no se entendió cuál.
  if (/QUINC|\bQ ?\d?\b/.test(a.nombre)) return null;
  const [viejo, nuevo] = esElSiguiente(a.dice, b.dice) ? [a, b] : esElSiguiente(b.dice, a.dice) ? [b, a] : [];
  if (!viejo) return null;
  return { resueltas: dos, entregas: [{ file: viejo.p.file, huecos: viejo.antes }, { file: nuevo.p.file, huecos: nuevo.ahora }] };
}

/**
 * @param {Array<{ name: string }>} files
 * @param {Array<{ id: string, fileType: string, varios?: boolean, ocupado?: boolean }>} huecos
 *   `varios`: el casillero junta más de un archivo · `ocupado`: ya tiene uno, o lo está leyendo o preguntando
 * @param {(file) => string|null} [recordado] el reporte que alguien ya dijo que es un archivo con ese nombre, otro mes
 * @returns {{ entregas: Array<{ file, huecos: string[] }>,
 *             preguntas: Array<{ file, motivo: 'nombre'|'varios'|'repetido'|'reemplaza', candidatos: string[] }>,
 *             rechazados: Array, afuera: Array }}
 *   `sabido` en una entrega: alguien ya dijo qué es ese nombre, así que el casillero no vuelve a dudar de él.
 *   `afuera`: el nombre dice que es un reporte conocido que ningún control elegido pide. No se pregunta uno por uno
 *   —al soltar la carpeta del mes son la mayoría—, se avisa en un renglón.
 */
export function repartir(files, huecos, recordado = () => null) {
  const entregas = [], preguntas = [], rechazados = [], afuera = [];
  const tipos = huecos.map(h => h.fileType);
  const destinos = files.map(file => {
    const aceptan = huecos.filter(h => isAcceptedFile(h.fileType, file));
    if (!aceptan.length) { rechazados.push(file); return null; }
    const porNombre = aceptan.filter(h => lleva(h, file));
    // Lo que ya se contestó otro mes vale mientras no haya dos con el mismo nombre: ahí hay que ver cuál es cuál.
    const esRepetido = files.some(o => o !== file && nombreSinFecha(o.name) === nombreSinFecha(file.name));
    const sabido = esRepetido ? [] : aceptan.filter(h => reporteDe(h.fileType) === recordado(file));
    // Tampoco vale si está el lugar del mes anterior (el mismo nombre va en uno u otro según el mes) o si ya hay un archivo.
    const alcanza = sabido.length > 0 && sabido.every(h => !h.ocupado) && !aceptan.some(a => sabido.some(b => esElAnteriorDe(a, b)));
    const dudoso = !porNombre.length || new Set(porNombre.map(h => reporteDe(h.fileType))).size > 1;
    if (dudoso && alcanza) return { file, elegidos: sabido, sabido: aceptan.map(h => h.id) };
    // Con un casillero solo no hay nada que elegir: si el nombre no coincide, avisa el casillero.
    const elegidos = porNombre.length ? porNombre : aceptan.length === 1 ? aceptan : null;
    // Si el nombre también nombra, aunque sea a medias, uno de los que se piden («Tabulado Categorías»), se pregunta.
    const nombraUno = aceptan.some(h => !siglasFor(h.fileType).length || dice(file, siglasFor(h.fileType)));
    if (!elegidos && !nombraUno && esDeOtroReporte(file.name, tipos)) { afuera.push(file); return null; }
    if (!elegidos) { preguntas.push({ file, motivo: 'nombre', candidatos: aceptan.map(h => h.id) }); return null; }
    if (new Set(elegidos.map(h => reporteDe(h.fileType))).size > 1) {
      preguntas.push({ file, motivo: 'varios', candidatos: elegidos.map(h => h.id) });
      return null;
    }
    return { file, elegidos };
  }).filter(Boolean);

  // Dos controles que piden el mismo reporte lo reciben los dos: es el mismo archivo del mes.
  const cuantos = new Map();
  for (const { elegidos } of destinos) for (const h of elegidos) cuantos.set(h.id, (cuantos.get(h.id) || 0) + 1);
  for (const { file, elegidos, sabido } of destinos) {
    if (sabido) {
      if (elegidos.every(h => cuantos.get(h.id) === 1)) entregas.push({ file, huecos: elegidos.map(h => h.id), sabido: true });
      else preguntas.push({ file, motivo: 'nombre', candidatos: sabido });
      continue;
    }
    const libres = elegidos.filter(h => h.varios || (!h.ocupado && cuantos.get(h.id) === 1));
    const trabados = elegidos.filter(h => !libres.includes(h));
    if (libres.length) entregas.push({ file, huecos: libres.map(h => h.id) });
    if (trabados.length) {
      preguntas.push({ file, motivo: trabados.some(h => cuantos.get(h.id) > 1) ? 'repetido' : 'reemplaza', candidatos: trabados.map(h => h.id) });
    }
  }
  const ordenadas = porFecha(preguntas, huecos);
  if (ordenadas) {
    entregas.push(...ordenadas.entregas);
    return { entregas, preguntas: preguntas.filter(p => !ordenadas.resueltas.includes(p)), rechazados, afuera };
  }
  return { entregas, preguntas, rechazados, afuera };
}

/**
 * ¿Lo que se contestó sirve para el mes que viene? No si el lugar es el del mes anterior, ni si se eligió entre el de
 * ahora y el anterior: el mismo nombre va en uno u otro según el mes.
 */
export function sePuedeRecordar(pregunta, huecoId, huecos) {
  const tipo = (id) => huecos.find(h => h.id === id)?.fileType;
  if (!['nombre', 'varios'].includes(pregunta.motivo) || !nombreSinFecha(pregunta.file.name) || anteriorDe(tipo(huecoId))) return false;
  return pregunta.motivo === 'nombre' || !pregunta.candidatos.some(id => anteriorDe(tipo(id)));
}

/**
 * Las respuestas posibles de una pregunta: una por reporte, que llena a la vez los lugares libres que lo piden. Un lugar
 * que ya tiene archivo va aparte y dice qué le pasa: contestar por uno no puede cambiar el de otro control sin avisar.
 *
 * @returns {Array<{ ids: string[], accion: ''|'cambia'|'suma' }>}
 */
export function respuestasDe(pregunta, huecos) {
  const grupos = new Map();
  for (const h of pregunta.candidatos.map(id => huecos.find(x => x.id === id)).filter(Boolean)) {
    const accion = !h.ocupado ? '' : h.varios ? 'suma' : 'cambia';
    // En «ese lugar ya tiene un archivo» la pregunta es justamente si se cambia: los que lo piden van juntos.
    const clave = `${reporteDe(h.fileType)}|${accion && pregunta.motivo !== 'reemplaza' ? h.id : accion}`;
    if (!grupos.has(clave)) grupos.set(clave, { ids: [], accion });
    grupos.get(clave).ids.push(h.id);
  }
  return [...grupos.values()];
}

/** Los lugares que se llenan al contestar `huecoId`: ése y los que van con él. */
export function lugaresDe(pregunta, huecoId, huecos) {
  const juntos = respuestasDe(pregunta, huecos).find(r => r.ids.includes(huecoId))?.ids || [];
  return [huecoId, ...juntos.filter(id => id !== huecoId)];
}

/**
 * Lo que queda por preguntar después de una respuesta. Los lugares contestados salen de las demás preguntas
 * (salvo los que juntan varios archivos): con dos Tabulados y dos lugares, contestar uno contesta el otro. Eso
 * vale sólo si el nombre ya decía qué reporte era; si no lo decía, se sigue preguntando aunque quede un lugar.
 *
 * @returns {{ preguntas: Array, entregas: Array<{ file, huecos: string[] }>, sobrantes: Array }}
 */
export function trasResponder(preguntas, respondida, huecoId, huecos) {
  const hueco = (id) => huecos.find(h => h.id === id);
  const tomados = lugaresDe(respondida, huecoId, huecos).filter(id => !hueco(id)?.varios);
  const quedan = [], entregas = [], sobrantes = [];
  const libres = (p) => p.candidatos.filter(id => !tomados.includes(id));
  const unReporte = (ids) => new Set(ids.map(id => reporteDe(hueco(id)?.fileType))).size === 1;
  const seResuelve = (p) => p.motivo === 'varios' && unReporte(libres(p));
  // Con tres Tabulados y dos lugares, contestar uno deja a los otros dos con el mismo lugar: hay que elegir.
  const pelean = new Map();
  for (const p of preguntas) {
    if (p === respondida || libres(p).length === p.candidatos.length || !seResuelve(p)) continue;
    for (const id of libres(p)) pelean.set(id, (pelean.get(id) || 0) + 1);
  }
  for (const p of preguntas) {
    if (p === respondida) continue;
    const candidatos = libres(p);
    if (candidatos.length === p.candidatos.length) { quedan.push(p); continue; }
    if (!candidatos.length) sobrantes.push(p.file);
    else if (seResuelve(p)) {
      if (candidatos.some(id => hueco(id)?.ocupado)) quedan.push({ ...p, candidatos, motivo: 'reemplaza' });
      else if (candidatos.some(id => !hueco(id)?.varios && pelean.get(id) > 1)) quedan.push({ ...p, candidatos, motivo: 'repetido' });
      else entregas.push({ file: p.file, huecos: candidatos });
    }
    else quedan.push({ ...p, candidatos });
  }
  return { preguntas: quedan, entregas, sobrantes };
}
