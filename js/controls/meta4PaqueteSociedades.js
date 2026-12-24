// meta4PaqueteSociedades.js — Un mismo número de legajo con datos de más de una
// sociedad en los meses que mira un control del paquete de Meta4 (PQA-3)
//
// Vive aparte porque lo usan los controles de `meta4Paquete.js` y los de
// `meta4PaqueteFiscal.js`, y ninguno de los dos puede importar al otro sin
// armar un ciclo.

/** Cuántos legajos se nombran en un aviso antes de decir "y N más". */
export const MAX_LEGAJOS_AVISO = 10;

/**
 * ¿La historia de empresas muestra un pase de una sociedad a otra? Las filas de
 * esas sociedades están todas y ninguna se pisa con las de la otra: una persona
 * trabaja en una y después en la otra. Si se pisan, o falta la historia de
 * alguna, pueden ser dos personas con el mismo número y no se puede afirmar.
 * El día en que termina una y empieza la otra no cuenta como superposición.
 *
 * @param {{ inicio: string|null, fin: string|null, sociedad: string|null }[]} filas - historia de empresas del legajo
 * @param {string[]} sociedades
 */
export function esPaseEntreSociedades(filas, sociedades) {
  if (!filas?.length || filas.some(h => !h.sociedad || !h.inicio)) return false;
  if (sociedades.some(s => !filas.some(h => h.sociedad === s))) return false;
  const propias = filas.filter(h => sociedades.includes(h.sociedad));
  return !propias.some((a, i) => propias.slice(i + 1).some(b => a.sociedad !== b.sociedad
    && a.inicio < (b.fin || '9999') && b.inicio < (a.fin || '9999')));
}

/** Los legajos con pagos de más de una sociedad que no son un pase, en los `meses` que mira el control hasta `period`. */
export function legajosDudosos(paquete, period, meses) {
  const [a, m] = period.split('-').map(Number);
  const porLegajo = new Map();
  for (let k = 0; k < meses; k++) {
    const t = a * 12 + m - 1 - k;
    const mes = `${String(Math.floor(t / 12)).padStart(4, '0')}-${String((t % 12) + 1).padStart(2, '0')}`;
    for (const x of paquete.legajosEnVariasSociedades(mes)) if (!porLegajo.has(x.legajo)) porLegajo.set(x.legajo, x);
  }
  return [...porLegajo.values()];
}

/** El aviso, para la tarjeta y el panel: el control los tomó como uno solo y puede haber tapado a uno con el otro. */
export function textoVariasSociedades(results) {
  const xs = results.variasSociedades || [];
  if (!xs.length) return null;
  const n = xs.length;
  const lista = xs.slice(0, MAX_LEGAJOS_AVISO).map(x => `${x.legajo} (sociedades ${x.sociedades.join(' y ')})`).join(', ');
  return `${n} legajo${n === 1 ? '' : 's'} con pagos de más de una sociedad en el mismo mes: ${lista}${n > MAX_LEGAJOS_AVISO ? ` y ${n - MAX_LEGAJOS_AVISO} más` : ''}. `
    + 'No se pudo confirmar si es una misma persona o dos con el mismo número: sus datos se tomaron juntos, como de una sola. Conviene revisarlos en Meta4.';
}
