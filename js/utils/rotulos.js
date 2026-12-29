// rotulos.js — Lo que un rótulo tiene que decir para que el número no engañe (D-226)

/** Qué le falta a un total, para su rótulo. `nombres`: los archivos que no se pudieron leer. Vacío si se leyeron todos. */
export const sinArchivos = (nombres, deQue) => (!nombres.length ? ''
  : nombres.length === 1 ? `sin el archivo ${nombres[0]}` : `sin ${nombres.length} archivos ${deQue}`);
