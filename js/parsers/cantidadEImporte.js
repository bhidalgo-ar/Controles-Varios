// cantidadEImporte.js — El Tabulado de Axton con dos columnas por concepto: cuál es el importe y cuál se descarta.
//
// El título está una sola vez, arriba de las dos, y abajo dice cuál es cuál («Cant» / «Imp»). Leído como los
// demás, "1000 - Sueldo Básico" valdría 30 (los días). Lo usan las tres formas en que llega el Tabulado de
// Controles, para que el título de cada concepto salga siempre igual y con el importe adentro.
/* global XLSX */
import { toNum } from '../utils/currency.js';

const CONCEPTO_CON_CODIGO = /^\d+\s*[-_]\s*\S/;

const texto  = v => String(v ?? '').trim();
const esCant = v => /^cant(idad)?\.?$/i.test(texto(v));
const esImp  = v => /^imp(orte)?\.?$/i.test(texto(v));

/**
 * Qué columnas del Tabulado se leen. La de cantidad queda afuera; el importe se queda con el título del concepto.
 * Decide el subtítulo y no la posición: sin él, si hay dos columnas por concepto, corta.
 *
 * Una columna suelta sin título —una cuenta que alguien dejó al costado— no es eso: se sigue y se avisa.
 *
 * @param {object} tabla
 * @param {any[]} tabla.titulos   la fila de títulos; la segunda columna de un concepto viene vacía
 * @param {any[]} tabla.debajo    la fila que sigue, alineada con los títulos
 * @param {any[][]} tabla.datos
 * @param {number} [tabla.primeraCol] la primera columna usada de la hoja, para nombrarla por su letra
 * @param {boolean} [tabla.unidas] el archivo dice que la columna sin título es del concepto de la izquierda
 * @returns {{ columnas: { col: number, colTitulo: number, titulo: string }[], avisos: string[] }}
 *   `col` es la columna de los datos y `colTitulo` la que tiene escrito el título
 */
export function columnasDeImporte({ titulos: crudos, debajo, datos, primeraCol = 0, unidas = false }) {
  const titulos = crudos.map(texto);
  // Con algo en el legajo, o con un número en cualquier lado, la fila de abajo ya es de una persona.
  const haySubtitulos = [titulos[0], ''].includes(texto(debajo[0])) && debajo.every(v => toNum(v) === null);
  const cant = i => haySubtitulos && esCant(debajo[i]);
  const imp  = i => haySubtitulos && esImp(debajo[i]);
  const letra = i => XLSX.utils.encode_col(primeraCol + i);

  const columnas = [];
  const soloCantidad = [];
  let hayPares = false;
  for (let i = 0; i < titulos.length; i++) {
    const titulo = titulos[i];
    const mismoTitulo = titulo && (titulos[i + 1] === '' || titulos[i + 1] === titulo);
    if (mismoTitulo && ((cant(i) && imp(i + 1)) || (imp(i) && cant(i + 1)))) {
      columnas.push({ col: imp(i) ? i : i + 1, colTitulo: i, titulo });
      hayPares = true;
      i++;
    } else if (titulo && cant(i) && titulos[i + 1] !== '') {
      soloCantidad.push(i);
    } else {
      columnas.push({ col: i, colTitulo: i, titulo });
    }
  }

  // Lo que quedó con dos columnas y no se sabe cuál es el importe.
  const esConcepto = c => CONCEPTO_CON_CODIGO.test(c.titulo);
  const conceptos = columnas.filter(esConcepto);
  const dobles = columnas.flatMap((c, k) => {
    const otra = columnas[k + 1];
    if (!c.titulo || !otra || otra.titulo) return [];
    const seguro = cant(c.col) || (esConcepto(c)
      && (unidas || /^cant/i.test(texto(debajo[c.col])) || /^cant/i.test(texto(debajo[otra.col])) || (imp(otra.col) && !imp(c.col))));
    const conNumeros = (hayPares || esConcepto(c)) && datos.some(fila => toNum(fila?.[otra.col]) !== null);
    // Si los demás traen las dos, ésta también: le falta el subtítulo y el importe se perdería.
    return seguro || conNumeros ? [{ titulo: c.titulo, otra: otra.col, seguro: seguro || hayPares }] : [];
  });

  const seguro = dobles.find(d => d.seguro);
  if (seguro || (dobles.length > 1 && dobles.length > conceptos.length / 2)) {
    throw new Error(`El Tabulado trae dos columnas en «${(seguro ?? dobles[0]).titulo}» y la segunda no tiene título: suele ser `
      + 'el de Axton con Cantidad e Importe, pero abajo de los títulos no dice cuál es cuál. Así, las cantidades se podrían '
      + 'leer como si fueran pesos. Bajalo de nuevo sin borrarle la fila «Cant» / «Imp», o con una sola columna de importe '
      + 'por concepto, y volvé a subirlo.');
  }

  return {
    columnas,
    avisos: [
      ...dobles.map(d => `La columna ${letra(d.otra)} del Tabulado, a la derecha de «${d.titulo}», `
        + `trae números y no tiene título: no se cuenta en ese concepto. Fijate que «${d.titulo}» traiga el importe y no la cantidad.`),
      ...soloCantidad.map(i => `La columna ${letra(i)} del Tabulado, «${titulos[i]}», trae sólo la cantidad y no el importe: no se leyó.`),
    ],
  };
}
