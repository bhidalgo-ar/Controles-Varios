// paqueteSession.js — El paquete Meta4 de la última corrida, en memoria.
//
// Al correr, la pantalla "Paquete Meta4" navega a los resultados y su estado se pierde: para sumar un
// archivo que faltaba y volver a correr había que ir al inicio, abrir el menú ⋯ y soltar otra vez la
// carpeta y los archivos del período. Esto guarda lo que el analista cargó (el paquete ya leído, los
// archivos del período, el período, las empresas y qué controles se destildaron) para que "Volver al
// paquete" lo deje como estaba.
//
// Vive sólo en memoria, igual que `runSession.js`: no se escribe en IndexedDB ni en ningún disco, y se
// pierde al cerrar o recargar la pestaña. Los datos del paquete no se guardan en ningún otro lado.

let _last = null;   // { clientId, sistema, runId, carga, nombre, period, empresas, avisoEmpresas, archivos, sinReconocer, noUsados, destildados, correrDeNuevo }

export function savePaqueteSession({ clientId, sistema = 'meta4', runId, carga, reportes, nombre, period, empresas, avisoEmpresas, archivos, sinReconocer, noUsados, destildados }) {
  _last = {
    clientId: Number(clientId),
    sistema,
    runId: Number(runId),
    carga, nombre, period, avisoEmpresas: avisoEmpresas ?? null,
    reportes: [...(reportes || [])],   // los de Axton, ya leídos
    empresas: [...(empresas || [])],
    archivos: Object.fromEntries(Object.entries(archivos || {}).map(([k, v]) => [k, [...(v || [])]])),
    sinReconocer: [...(sinReconocer || [])],
    noUsados: [...(noUsados || [])],
    destildados: [...(destildados || [])],
    correrDeNuevo: false,
  };
}

/** El paquete que quedó cargado para ese cliente (y de ese sistema, si se pide), si todavía está en memoria. */
export function getPaqueteSession(clientId, sistema = null) {
  return _last && _last.clientId === Number(clientId) && (!sistema || _last.sistema === sistema) ? _last : null;
}

/**
 * "Ejecutar de nuevo" desde los resultados de la corrida `runId`: marca que, al abrir la pantalla del
 * paquete, vuelva a correr. Sólo si lo que está en memoria es el paquete de esa corrida; de otra, no se
 * sabría qué se está repitiendo. Devuelve si quedó marcado.
 */
export function pedirCorrerDeNuevo(clientId, runId) {
  const s = getPaqueteSession(clientId);
  if (!s || s.runId !== Number(runId)) return false;
  s.correrDeNuevo = true;
  return true;
}

/** Lee y apaga la marca de "correr de nuevo": se usa una sola vez. */
export function tomarCorrerDeNuevo(clientId, sistema = null) {
  const s = getPaqueteSession(clientId, sistema);
  if (!s || !s.correrDeNuevo) return false;
  s.correrDeNuevo = false;
  return true;
}

let _traspaso = null;   // { clientId, files, archivos, sinReconocer }

/** Lo que se soltó en «Paquete de Axton» y era de Meta4, para que «Paquete Meta4» lo reciba sin elegirlo otra vez. */
export function dejarTraspaso({ clientId, files, archivos, sinReconocer }) {
  _traspaso = { clientId: Number(clientId), files: [...files], archivos: { ...archivos }, sinReconocer: [...sinReconocer] };
}

/** Lo toma una sola vez: si no es de este cliente, se descarta. */
export function tomarTraspaso(clientId) {
  const t = _traspaso;
  _traspaso = null;
  return t && t.clientId === Number(clientId) ? t : null;
}
