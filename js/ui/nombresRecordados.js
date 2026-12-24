// nombresRecordados.js — Qué archivo es cada nombre que la app no reconoce, según lo que contestó el analista (D-165)
//
// Se guarda por cliente y en este navegador (localStorage), como `viewPreference.js`, y no en la configuración del
// cliente: ésa se exporta y se comparte, y el nombre de un archivo lo escribe una persona.

import { anteriorDe, reporteDe } from './fileTypes.js';
import { nombreSinFecha } from './repartirArchivos.js';

const claveDe = (clientCode) => `archivos:${clientCode}`;

function leer(clientCode) {
  try {
    return JSON.parse(localStorage.getItem(claveDe(clientCode))) || {};
  } catch {
    return {}; // Sin localStorage (o con algo roto adentro) se vuelve a preguntar: no se pierde nada.
  }
}

/** El reporte que se dijo que era un archivo con ese nombre, o `null`. */
export function reporteRecordado(clientCode, fileName) {
  const nombre = nombreSinFecha(fileName);
  return (nombre && Object.hasOwn(leer(clientCode), nombre) && leer(clientCode)[nombre]) || null;
}

export function recordarReporte(clientCode, fileName, reporte) {
  const nombre = nombreSinFecha(fileName);
  if (!nombre || !clientCode) return;
  try {
    localStorage.setItem(claveDe(clientCode), JSON.stringify({ ...leer(clientCode), [nombre]: reporte }));
  } catch { /* no es crítico: el mes que viene se pregunta de nuevo */ }
}

/** Lo contestado estaba mal, o ese nombre se cargó a mano en otro lugar: la próxima vez se pregunta de nuevo. */
export function olvidarNombre(clientCode, fileName) {
  const { [nombreSinFecha(fileName)]: olvidado, ...resto } = leer(clientCode);
  if (!olvidado) return;
  try { localStorage.setItem(claveDe(clientCode), JSON.stringify(resto)); } catch { /* sin localStorage no había nada guardado */ }
}

/**
 * Un archivo que se acaba de cargar en un casillero, a mano o no. Si se había contestado que ese nombre es otro reporte,
 * una de las dos cosas está mal: se olvida y la próxima vez se pregunta. El lugar del mes anterior no desmiente nada.
 */
export function revisarLoRecordado(clientCode, fileType, data) {
  if (anteriorDe(fileType)) return;
  for (const name of data?.entries?.length ? data.entries.map(e => e.fileName) : [data?.fileName]) {
    const dicho = reporteRecordado(clientCode, name);
    if (dicho && dicho !== reporteDe(fileType)) olvidarNombre(clientCode, name);
  }
}

/** Al borrar un cliente: el que se cree después con el mismo código no hereda nada. */
export function olvidarNombres(clientCode) {
  try { localStorage.removeItem(claveDe(clientCode)); } catch { /* no había nada */ }
}
