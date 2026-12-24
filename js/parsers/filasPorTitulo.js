// filasPorTitulo.js — Las filas de una hoja, por título de columna y con los títulos sin espacios de más.
//
// La pantalla muestra los títulos recortados. Si el lector los deja crudos, la columna "SAL_BASE " figura
// reconocida pero sus importes se leen como si no existieran, y el control cierra en verde sin haber
// comparado nada.
/* global XLSX */

/**
 * @param {object} sheet    hoja de SheetJS, con los títulos en la primera fila
 * @param {object} mapping  las columnas elegidas por el analista, para saber si la repetida es una de ellas
 * @returns {{ rows: object[], warnings: string[] }}
 */
export function filasPorTitulo(sheet, mapping = {}) {
  const crudas = XLSX.utils.sheet_to_json(sheet, { defval: null });
  if (crudas.length === 0) throw new Error('El archivo está vacío o no tiene filas de datos.');

  const titulos = Object.keys(crudas[0]);
  if (titulos.every(t => t === t.trim() || t.trim() === '')) return { rows: crudas, warnings: [] };

  // El que ya venía bien escrito se queda con el nombre; el que lo repite al recortarlo lleva número, igual
  // que en el Tabulado HTML. Pisarlo perdería una de las dos columnas sin que nadie se entere.
  const usados = new Set(titulos.filter(t => t === t.trim()));
  const repetidos = new Set();
  const nuevos = titulos.map(t => {
    const limpio = t.trim();
    if (t === limpio || limpio === '') return t;
    let nombre = limpio;
    for (let n = 2; usados.has(nombre); n++) nombre = `${limpio}__${n}`;
    if (nombre !== limpio) repetidos.add(limpio);
    usados.add(nombre);
    return nombre;
  });

  const elegidos = Object.values(mapping).filter(v => typeof v === 'string').map(v => v.trim());
  const ambiguo = [...repetidos].find(t => elegidos.includes(t));
  if (ambiguo) {
    throw new Error(`El archivo trae más de una columna «${ambiguo}» (alguna con espacios de más en el título) `
      + 'y no se puede saber cuál usar. Dejá una sola, o cambiale el nombre a la que sobra, y volvé a subirlo.');
  }

  return {
    rows: crudas.map(fila => Object.fromEntries(titulos.map((t, i) => [nuevos[i], fila[t]]))),
    warnings: [...repetidos].map(t =>
      `El archivo trae más de una columna «${t}» (alguna con espacios de más en el título): las repetidas figuran numeradas.`),
  };
}

/** ¿La celda del legajo dice "TOTAL GENERAL", "Subtotal…"? Es una suma, no una persona. */
export const esTextoDeTotal = v => /^(sub[\s-]?)?total(es)?\b/i.test(String(v ?? '').trim());

/** ¿El texto puede ser un legajo? Con letras o guiones también ("A12", "12-B"), pero con algún número y sin espacios. */
export const pareceLegajo = v => /^[\p{L}\d._/-]*\d[\p{L}\d._/-]*$/u.test(String(v ?? '').trim());

/**
 * Las filas que traen legajo. Afuera quedan subtotales, separadores y los títulos repetidos a mitad del
 * archivo; si no queda ninguna, la columna no es la del legajo y se corta: seguir con cero empleados no
 * controla nada.
 */
export function filasConLegajo(rows, columna) {
  const conLegajo = rows.filter(r => {
    const legajo = String(r[columna] ?? '').trim();
    return legajo !== '' && legajo !== columna && !esTextoDeTotal(legajo);
  });
  if (conLegajo.length === 0) throw new Error(errorSinLegajos(rows.length, columna));
  return conLegajo;
}

/** El aviso de las filas que se dejaron afuera por no reconocer el legajo: cuántas y dónde están. */
export function textoFilasSinLeer(filas) {
  const n = filas.length;
  return `${n} ${n === 1 ? 'fila quedó' : 'filas quedaron'} afuera porque lo que traen en la columna del legajo no parece un legajo `
    + `(fila ${filas.slice(0, 5).join(', ')}${n > 5 ? ` y ${n - 5} más` : ''}). Revisá si son personas.`;
}

export function errorSinLegajos(filas, columna) {
  return `Se leyeron ${filas} filas pero ninguna trae un legajo en la columna «${columna}». `
    + 'Revisá que sea la columna correcta y que el archivo sea el que corresponde.';
}
