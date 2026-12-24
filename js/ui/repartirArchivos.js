// repartirArchivos.js — De todos los archivos que se sueltan juntos, cuál va en cada casillero (D-165)
//
// Un archivo se entrega solo cuando su nombre lo dice y hay un único casillero posible. Con cualquier otra
// cosa —el nombre no dice nada, lo dice de dos reportes a la vez, hay dos Tabulados en pantalla, el casillero
// ya tiene un archivo— se pregunta. Un archivo puesto en el casillero equivocado corre igual y da números
// coherentes: no lo detecta nadie.

import { isAcceptedFile, nameMatchesSiglas, siglasAjenasFor, siglasFuertesFor } from './fileTypes.js';

const dice = (file, siglas) => siglas.length > 0 && nameMatchesSiglas(file.name, siglas);
const lleva = (hueco, file) => dice(file, siglasFuertesFor(hueco.fileType)) && !dice(file, siglasAjenasFor(hueco.fileType));

/**
 * @param {Array<{ name: string }>} files
 * @param {Array<{ id: string, fileType: string, varios?: boolean, ocupado?: boolean }>} huecos
 *   `varios`: el casillero junta más de un archivo · `ocupado`: ya tiene uno, o lo está leyendo o preguntando
 * @returns {{ entregas: Array<{ file, huecos: string[] }>,
 *             preguntas: Array<{ file, motivo: 'nombre'|'varios'|'repetido'|'reemplaza', candidatos: string[] }>,
 *             rechazados: Array }}
 */
export function repartir(files, huecos) {
  const entregas = [], preguntas = [], rechazados = [];
  const destinos = files.map(file => {
    const aceptan = huecos.filter(h => isAcceptedFile(h.fileType, file));
    if (!aceptan.length) { rechazados.push(file); return null; }
    const porNombre = aceptan.filter(h => lleva(h, file));
    // Con un casillero solo no hay nada que elegir: si el nombre no coincide, avisa el casillero.
    const elegidos = porNombre.length ? porNombre : aceptan.length === 1 ? aceptan : null;
    if (!elegidos) { preguntas.push({ file, motivo: 'nombre', candidatos: aceptan.map(h => h.id) }); return null; }
    if (new Set(elegidos.map(h => h.fileType)).size > 1) {
      preguntas.push({ file, motivo: 'varios', candidatos: elegidos.map(h => h.id) });
      return null;
    }
    return { file, elegidos };
  }).filter(Boolean);

  // Dos controles que piden el mismo reporte lo reciben los dos: es el mismo archivo del mes.
  const cuantos = new Map();
  for (const { elegidos } of destinos) for (const h of elegidos) cuantos.set(h.id, (cuantos.get(h.id) || 0) + 1);
  for (const { file, elegidos } of destinos) {
    const libres = elegidos.filter(h => h.varios || (!h.ocupado && cuantos.get(h.id) === 1));
    const trabados = elegidos.filter(h => !libres.includes(h));
    if (libres.length) entregas.push({ file, huecos: libres.map(h => h.id) });
    if (trabados.length) {
      preguntas.push({ file, motivo: trabados.some(h => cuantos.get(h.id) > 1) ? 'repetido' : 'reemplaza', candidatos: trabados.map(h => h.id) });
    }
  }
  return { entregas, preguntas, rechazados };
}

/**
 * Lo que queda por preguntar después de una respuesta. El casillero contestado sale de las demás preguntas
 * (salvo que junte varios archivos): con dos Tabulados y dos lugares, contestar uno contesta el otro. Eso
 * vale sólo si el nombre ya decía qué reporte era; si no lo decía, se sigue preguntando aunque quede un lugar.
 *
 * @returns {{ preguntas: Array, entregas: Array<{ file, huecos: string[] }>, sobrantes: Array }}
 */
export function trasResponder(preguntas, respondida, huecoId, huecos) {
  const varios = huecos.find(h => h.id === huecoId)?.varios;
  const quedan = [], entregas = [], sobrantes = [];
  // Con tres Tabulados y dos lugares, contestar uno deja a los otros dos con el mismo lugar: hay que elegir.
  const unico = (p) => p !== respondida && p.motivo === 'varios' && p.candidatos.length === 2 && p.candidatos.includes(huecoId)
    ? p.candidatos.find(id => id !== huecoId) : null;
  const pelean = new Map();
  for (const p of preguntas) { const id = unico(p); if (id) pelean.set(id, (pelean.get(id) || 0) + 1); }
  for (const p of preguntas) {
    if (p === respondida) continue;
    if (varios || !p.candidatos.includes(huecoId)) { quedan.push(p); continue; }
    const candidatos = p.candidatos.filter(id => id !== huecoId);
    if (!candidatos.length) sobrantes.push(p.file);
    else if (candidatos.length === 1 && p.motivo === 'varios') {
      const lugar = huecos.find(h => h.id === candidatos[0]);
      if (lugar?.ocupado) quedan.push({ ...p, candidatos, motivo: 'reemplaza' });
      else if (!lugar?.varios && pelean.get(candidatos[0]) > 1) quedan.push({ ...p, candidatos, motivo: 'repetido' });
      else entregas.push({ file: p.file, huecos: candidatos });
    }
    else quedan.push({ ...p, candidatos });
  }
  return { preguntas: quedan, entregas, sobrantes };
}
