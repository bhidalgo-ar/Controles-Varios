// sinCorrer.js — Avisa antes de cerrar o recargar la pestaña si hay archivos cargados que todavía no se corrieron (D-216).
//
// Los archivos viven sólo en memoria: al cerrar se pierden y hay que subirlos otra vez. El texto de la ventana lo
// pone cada navegador. Lo que ya se corrió no avisa: sus resultados quedaron guardados.

let _pantalla = null;             // { root, cargados }
const _corridos = new WeakSet();

const objetos = (lista) => lista.filter(x => x && typeof x === 'object');

/** Estos archivos ya se corrieron y la corrida quedó guardada. */
export function marcarCorridos(archivos) {
  for (const a of objetos(archivos)) _corridos.add(a);
}

/** La pantalla donde se cargan archivos dice cuáles tiene. Deja de contar cuando se cambia de pantalla. */
export function vigilarSinCorrer(root, cargados) { _pantalla = { root, cargados }; }

export function quedaSinCorrer() {
  if (!_pantalla?.root.isConnected) return false;
  return objetos(_pantalla.cargados()).some(a => !_corridos.has(a));
}

globalThis.addEventListener?.('beforeunload', (e) => { if (quedaSinCorrer()) e.preventDefault(); });
