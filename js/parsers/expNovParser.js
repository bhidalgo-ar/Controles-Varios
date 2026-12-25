// expNovParser.js — Lector de la familia ExpNov (el importador de novedades de Axton)
//
// Cimiento N0a de la familia de Novedades (`specs/familia-novedades-axton.md`,
// D-070). Lee la planilla de novedades / importador `F2_Consolidada` de Axton:
// hoja `d  axFiles …ExpNov…`, una fila por empleado y una columna por concepto.
//
// **Todo por firma, nada por posición.** El relevamiento de los 7 clientes Axton
// dejó por escrito que acá no hay nada fijo: el bloque de identificación mide 3,
// 6, 8, 9 o 31 columnas (el primer concepto cae en D, E, F, G, I, J o AF), el
// bloque puede estar corrido una fila para abajo —con totales por concepto en la
// fila 1, no metadata—, y la fila de nombres en criollo puede no existir. Por eso
// el ancla es la **fila que contiene `Legajo` y `Apellido y Nombres`**, la fila de
// códigos es la que está pegada a ella (arriba o abajo, las dos variantes
// existen), y el primer concepto es la primera columna a su derecha que trae un
// código.
//
// Lo que este lector NO hace, a propósito:
//   · **No normaliza legajos.** Salen crudos, tal como los trae el archivo:
//     quién es el mismo empleado lo decide el control con `makeLegajoKey`, que
//     depende del cliente (D-038/D-042).
//   · **No deduce el período.** La fecha de la fila 1 puede ser la de la
//     plantilla original (POP: `09/08/2024` en archivos de 2026). El período lo
//     declara el analista (D-070).
//   · **No decide por el criollo.** El rótulo del concepto cambia entre archivos
//     del mismo cliente y del mismo mes (17 casos en Coelsa): el código es lo
//     único que identifica (D-039).
//   · **No convierte unidades.** Informa lo que declara la celda y listo (D-065).
//   · **No ignora nada en silencio.** Las columnas sin código salen listadas con
//     su rótulo y cuántas celdas cargadas tienen, y su contenido celda por celda
//     en `celdasSinCodigo` —para que quien las consuma pueda ofrecer resolver el
//     código y decir quién quedó afuera—; los valores que no se pueden leer, las
//     filas sin legajo y las hojas que no se leyeron salen como aviso.
//
/* global XLSX */
import { toNum, isUnreadableAmount } from '../utils/currency.js';
import { leerLibro } from '../utils/leerExcel.js';
import { sheetRows, firstRowWithData, firstColumn, isHiddenSheet } from './leerHoja.js';
import { mergeParsedFiles } from './mergeFiles.js';

/** Firma del nombre de hoja: `HidalgoExpNov_1132_2`, `Hidalgo ExpNov_1251_`, … */
export const SHEET_EXPNOV_RE = /expnov/i;

// Hasta dónde se busca la fila de encabezados. El máximo relevado es la fila 3
// (SIASA y el F2 de Coelsa, todo corrido una fila); el margen es para un archivo
// con más preámbulo del visto.
const MAX_FILAS_PREAMBULO = 15;

// Un código de concepto de Axton es numérico (`1000`, `605705`). Los no numéricos
// existen (`SAL BAS` en Geopagos) pero no se dan por código solos: ver
// `resolverColumnas`.
const CODIGO_NUMERICO = /^\d{1,10}$/;

// `#1000` arriba de un concepto no es un código de Axton: en las planillas que lo traen es el número del concepto en otro
// sistema, y ese mismo número en Axton puede ser otra cosa. Tomarlo generaría un importador con los conceptos cambiados.
const NUMERAL = /^#\d{1,10}$/;

// Una celda con error de Excel (#N/D de un BUSCARV, #¡REF!): también cuando la pegaron como texto. No es un legajo,
// ni un código, ni una novedad vacía.
const ERROR_EXCEL = /^#[¡¿]?[A-ZÁÉÍÓÚ/0_]+[!?]?$/i;

// Lo que puede traer una cantidad o un importe: dígitos, separadores y signo. Es más estricto que `toNum`, que acepta
// "50%" o "USD 500": acá esa celda va a un archivo que se liquida, y leerla como 50 o como pesos sería adivinar.
const NO_ES_DE_NUMERO = /[^\d.,()+\-\s\u2010-\u2015\u2212]/;

// Horas, días y porcentajes no llegan a esto en un mes. Un número así sin signo pesos casi seguro es plata (D-176).
export const CANTIDAD_RARA = 1000;

// Qué hacer con una planilla sin códigos. Sólo el Importador de Novedades los deja poner en el Paso 2: el control que no
// lo ofrece cambia esta frase por la suya.
export const PONER_CODIGO_EN_PASO_2 = 'Hay que ponerle el código a cada una, o marcar que no va.';

/**
 * Lee un archivo de la familia ExpNov.
 *
 * @param {ArrayBuffer} arrayBuffer
 * @returns {{ parsedRows: object[], parseMetadata: object }}
 *   `parsedRows` es **una fila por celda cargada** —la unidad de este formato es
 *   la novedad, no el empleado—:
 *     `{ legajo, codigo, cantidad, importe, unidadDeclarada, fila, col, letraCol }`
 *   `legajo` viaja crudo; `cantidad`/`importe` son `null` cuando el archivo no
 *   los trae (`null` no es `0`); `unidadDeclarada` es `'cantidad_e_importe'`
 *   cuando la celda vino con la forma `cantidad$importe` y `'cantidad'` cuando
 *   vino un valor suelto.
 *   `parseMetadata` lleva las columnas (con y sin código), los empleados, la
 *   metadata del archivo y los avisos.
 * @throws {Error} con mensaje en español si el archivo no tiene la forma esperada
 */
export function parseExpNov(arrayBuffer) {
  const workbook = leerLibro(arrayBuffer, { type: 'array', cellDates: true });
  if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
    throw new Error('El archivo no tiene hojas.');
  }

  const avisos = [];
  const hoja   = elegirHoja(workbook, avisos);
  const { nombre: sheetName, rows, maxCol, ancla } = hoja;

  const { filaCodigos, filaCriollo, sinCodigos } = resolverFilasDeEncabezado(rows, ancla, maxCol, sheetName);
  const filaDatos = Math.max(ancla.fila, filaCodigos) + 1;

  const { columnas, columnasSinCodigo, primerConcepto } =
    resolverColumnas(rows, filaCodigos, filaCriollo, ancla, maxCol, avisos);

  if (sinCodigos) {
    avisos.push(
      'La planilla no trae ningún código de concepto de Axton: leí las columnas por su nombre y ninguna entró. '
      + PONER_CODIGO_EN_PASO_2
      + (hayNumeral(rows[ancla.fila - 1]) ? ' Los números con # de la planilla no los tomé como código: pueden ser de otro sistema.' : '')
    );
  } else if (columnas.length === 0) {
    throw new Error(
      `No encontré ninguna columna de concepto en la hoja "${sheetName}". Se esperaba, a la derecha de `
      + `"Legajo" (columna ${letraCol(ancla.colLegajo)}), una fila con los códigos de concepto; `
      + `en la fila ${filaCodigos + 1} encontré: ${muestraDeFila(rows[filaCodigos], ancla.colLegajo + 1, maxCol)}.`
    );
  }

  // ── Datos ──────────────────────────────────────────────────────────────────
  const parsedRows   = [];
  const empleados    = [];
  const legajosVistos = new Set();
  const filasSinLegajo = [];
  const filasDeTotal   = [];
  const filasSoloError = [];
  const noParseables   = [];
  const celdasSinCodigo = [];
  const ultimoEmpleado = rows.findLastIndex((fila, f) => f >= filaDatos && textoSinError(fila?.[ancla.colLegajo]) !== '');

  for (let f = filaDatos; f < rows.length; f++) {
    const fila   = rows[f] || [];
    const legajo = textoSinError(fila[ancla.colLegajo]);

    // Sin legajo no es una fila de empleado: separadores, las notas que el
    // analista escribe abajo de la tabla, o un empleado al que le falta el número.
    // No se descartan en silencio — se cuentan y salen como aviso. El total al pie
    // va aparte: no es una novedad que se haya perdido.
    if (esFilaDeTotal(fila, ancla) || (f > ultimoEmpleado && esSumaAlPie(rows, f, filaDatos, ancla, filasDeTotal))
      || esTotalConConteo(rows, f, filaDatos, ancla, empleados, filasDeTotal, [...columnas, ...columnasSinCodigo])) {
      filasDeTotal.push(f + 1);
      continue;
    }
    if (legajo === '') {
      // Fórmulas arrastradas más allá de la última fila: sin legajo y con puros errores, no hay nadie a quien le falte
      // algo. Si el error está en la celda del legajo sí puede haberlo, y cuenta como fila sin legajo.
      if (fila.some((c, i) => i >= ancla.colLegajo && (i === ancla.colLegajo ? textoCrudo(c) : textoSinError(c)) !== '')) {
        filasSinLegajo.push(f + 1);
      } else if (fila.some(c => textoCrudo(c) !== '')) {
        filasSoloError.push(f + 1);
      }
      continue;
    }

    legajosVistos.add(legajo);
    empleados.push({
      fila: f + 1,
      legajo,
      apellidoNombre: ancla.colApellido === null ? null : textoSinError(fila[ancla.colApellido]),
    });

    for (const col of columnas) {
      const v = parseValorCelda(fila[col.col]);
      if (v.vacia) continue;                    // celda vacía = no tiene esa novedad; NO es cero
      if (v.error) {
        noParseables.push({ fila: f + 1, letraCol: col.letra, codigo: col.codigo, texto: v.texto, motivo: v.error });
        continue;
      }
      col.celdasCargadas++;
      if (v.parcial) {
        noParseables.push({
          fila: f + 1, letraCol: col.letra, codigo: col.codigo, texto: v.texto,
          motivo: MOTIVO_PARCIAL,
        });
      }
      parsedRows.push({
        legajo,
        codigo:          col.codigo,
        cantidad:        v.cantidad,
        importe:         v.importe,
        unidadDeclarada: v.unidadDeclarada,
        fila:            f + 1,
        col:             col.col,
        letraCol:        col.letra,
        // Una de las dos mitades no se pudo leer: quien arma el importador la deja afuera entera.
        ...(v.parcial ? { parcial: true } : {}),
      });
    }

    // Una columna sin código no tiene concepto al que asignarle el valor, pero
    // lo que tiene escrito adentro no se descarta: viaja en `celdasSinCodigo`
    // con su rótulo. Es lo que le permite al control ofrecerle al analista
    // resolver el código contra el catálogo del cliente (D-039) sin volver a
    // abrir el archivo, y decir QUIÉN quedó afuera y no sólo cuántas celdas.
    for (const col of columnasSinCodigo) {
      const v = parseValorCelda(fila[col.col]);
      if (v.vacia) continue;                    // celda vacía = no tiene esa novedad; NO es cero
      col.celdasCargadas++;
      celdasSinCodigo.push({
        legajo,
        rotulo:          col.rotulo,
        cantidad:        v.cantidad ?? null,
        importe:         v.importe ?? null,
        unidadDeclarada: v.unidadDeclarada ?? null,
        texto:           v.texto ?? null,
        // Motivo cuando no es un número (`"Revisar que se aplique…"`): la
        // columna todavía no tiene código, así que no es un valor no parseable
        // de un concepto — se informa recién si el analista le asigna uno.
        noParseable:     v.error || null,
        ...(v.parcial ? { parcial: true } : {}),
        fila:            f + 1,
        col:             col.col,
        letraCol:        col.letra,
      });
    }
  }

  if (empleados.length === 0) {
    throw new Error(
      `La hoja "${sheetName}" no tiene filas de empleado: se esperaba al menos una fila con legajo en la `
      + `columna ${letraCol(ancla.colLegajo)}, desde la fila ${filaDatos + 1}.`
    );
  }

  // ── Avisos ─────────────────────────────────────────────────────────────────
  const conCarga = columnasSinCodigo.filter(c => c.celdasCargadas > 0);
  if (conCarga.length > 0) {
    avisos.push(
      `${conCarga.length} ${conCarga.length === 1 ? 'columna sin código tiene' : 'columnas sin código tienen'} `
      + `datos cargados y no se pueden asignar a ningún concepto: `
      + conCarga.map(c => `${c.letra} "${c.rotulo || '(sin rótulo)'}" (${c.celdasCargadas})`).join(', ') + '.'
    );
  }
  if (filasSinLegajo.length > 0) {
    avisos.push(
      `${filasSinLegajo.length} ${filasSinLegajo.length === 1 ? 'fila con datos no tiene' : 'filas con datos no tienen'} `
      + `legajo y no se leyeron (fila ${filasSinLegajo.slice(0, 5).join(', ')}`
      + `${filasSinLegajo.length > 5 ? ', …' : ''}). Fijate si es una nota o un empleado al que le falta el legajo.`
    );
  }
  if (filasSoloError.length > 0) {
    avisos.push(
      `${filasSoloError.length} ${filasSoloError.length === 1 ? 'fila no trae' : 'filas no traen'} legajo y lo único que `
      + `${filasSoloError.length === 1 ? 'tiene' : 'tienen'} son errores de Excel (fila ${filasSoloError.slice(0, 5).join(', ')}`
      + `${filasSoloError.length > 5 ? ', …' : ''}): suelen ser fórmulas arrastradas de más y no se leyeron.`
    );
  }
  if (filasDeTotal.length > 0) {
    avisos.push(filasDeTotal.length === 1
      ? `La fila ${filasDeTotal[0]} es un total al pie: no se leyó como novedad.`
      : `Las filas ${filasDeTotal.slice(0, 5).join(', ')}${filasDeTotal.length > 5 ? ', …' : ''} son totales al pie: `
        + 'no se leyeron como novedades.');
  }
  if (noParseables.length > 0) {
    avisos.push(
      `${noParseables.length} ${noParseables.length === 1 ? 'valor no se pudo leer' : 'valores no se pudieron leer'}: `
      + noParseables.slice(0, 5)
        .map(v => `fila ${v.fila}, columna ${v.letraCol}${v.codigo ? ` (${v.codigo})` : ''} — ${v.motivo}`)
        .join('; ') + (noParseables.length > 5 ? '; …' : '') + '.'
    );
  }

  const metaArchivo = leerMetadataArchivo(rows, Math.min(ancla.fila, filaCodigos));
  if (metaArchivo.fechaArchivo) {
    avisos.push(
      `Arriba de la tabla figura la fecha ${metaArchivo.fechaArchivo}: es la del archivo o la de la plantilla original, `
      + 'no el período. El período lo declarás vos al cargar el archivo.'
    );
  }

  return {
    parsedRows,
    parseMetadata: {
      sheetName,
      totalRows:     parsedRows.length,
      uniqueLegajos: legajosVistos.size,
      conceptos:     [...new Set(columnas.map(c => c.codigo))],
      // El período NO sale del archivo: lo declara el analista (D-070).
      periodo: null,
      ...metaArchivo,
      columnas: columnas.map(({ col, letra, codigo, rotulo, celdasCargadas, duplicado, codigoNoNumerico }) =>
        ({ col, letra, codigo, rotulo, celdasCargadas, duplicado, codigoNoNumerico })),
      columnasSinCodigo: columnasSinCodigo.map(({ col, letra, rotulo, celdasCargadas }) =>
        ({ col, letra, rotulo, celdasCargadas })),
      // Los valores que traen esas columnas, celda por celda. Están acá y no en
      // `parsedRows` a propósito: `parsedRows` es lo que YA tiene concepto, y
      // mezclar las dos cosas haría que un total de novedades incluya en
      // silencio lo que todavía no se pudo asignar.
      celdasSinCodigo,
      empleados,
      noParseables,
      filasSinLegajo,
      filasDeTotal,
      bloqueIdentificacion: {
        hastaCol: primerConcepto - 1,
        letraHasta: letraCol(primerConcepto - 1),
        columnas: rangoDeColumnas(rows[ancla.fila], hoja.primeraCol, primerConcepto - 1),
      },
      filaEncabezado:  ancla.fila + 1,
      filaCodigos:     filaCodigos + 1,
      filaCriollo:     filaCriollo === null ? null : filaCriollo + 1,
      primeraFilaDatos: filaDatos + 1,
      avisos,
      parsedAt: new Date().toISOString(),
    },
  };
}

/**
 * Junta varias planillas (o varios importadores) del mismo mes: SIASA carga una por unidad organizativa.
 *
 * Con una sola devuelve lo mismo que el lector. Con más de una, cada fila, cada columna y cada celda lleva de qué
 * archivo salió (`planilla`, su posición, y `archivo`, su nombre): «columna R, fila 4» no alcanza para encontrarla, y la
 * misma letra es otro concepto en otra planilla. `planillas` guarda lo leído de cada una: el importador que se sube a
 * Axton sale por unidad organizativa.
 */
export function mergeExpNov(entries) {
  const { duplicates, files } = mergeParsedFiles(entries).parseMetadata;
  if (entries.length === 1) {
    const { parsedRows, parseMetadata } = entries[0];
    return { parsedRows, parseMetadata: { ...parseMetadata, files, duplicates } };
  }

  const metas = entries.map(e => e.parseMetadata || {});
  const marcadas = (lista) => entries.flatMap((e, i) => (lista(metas[i], e) || [])
    .map(x => ({ ...(typeof x === 'object' ? x : { fila: x }), planilla: i, archivo: e.fileName })));
  const parsedRows = entries.flatMap((e, i) => e.parsedRows.map(r => ({ ...r, planilla: i })));

  return {
    parsedRows,
    parseMetadata: {
      sheetName:     null,
      totalRows:     parsedRows.length,
      uniqueLegajos: new Set(metas.flatMap(m => (m.empleados || []).map(e => e.legajo))).size,
      conceptos:     [...new Set(metas.flatMap(m => m.conceptos || []))],
      periodo:       null,
      unidadOrganizativa: null,
      empresa:       metas.every(m => m.empresa === metas[0].empresa) ? metas[0].empresa ?? null : null,
      columnas:          marcadas(m => m.columnas),
      columnasSinCodigo: marcadas(m => m.columnasSinCodigo),
      celdasSinCodigo:   marcadas(m => m.celdasSinCodigo),
      empleados:         marcadas(m => m.empleados),
      noParseables:      marcadas(m => m.noParseables),
      filasSinLegajo:    marcadas(m => m.filasSinLegajo),
      avisos: entries.flatMap((e, i) => [
        // Sola, una planilla así frena el control. Entre otras puede ser una unidad sin novedades en el mes: se dice.
        ...(e.parsedRows.length ? [] : ['no trae ninguna novedad con código de concepto.']),
        ...(metas[i].avisos || []),
      ].map(a => `${e.fileName}: ${a}`)),
      planillas: entries.map((e, i) => ({ archivo: e.fileName, meta: metas[i] })),
      files,
      duplicates,
      parsedAt: new Date().toISOString(),
    },
  };
}

/** «EMPRESA » Unidad Principal » FUERA DE CONVENIO»: lo que distingue a una unidad organizativa de las otras es el final. */
export function uoCorta(uo) {
  return String(uo?.nombre || '').split(/[»>]/).pop().trim() || String(uo?.nro ?? uo?.numero ?? '');
}

/**
 * Cómo se nombra en pantalla la unidad de cada archivo de una corrida con varios. Si dos quedan iguales (NORTE » CHOFERES
 * y SUR » CHOFERES, o la misma unidad en dos archivos), el nombre del archivo las separa.
 */
export function nombresDeUnidad(planillas) {
  const cortas = planillas.map(p => uoCorta(p.meta?.unidadOrganizativa) || p.archivo);
  const conArchivo = cortas.map((c, i) => (cortas.filter(x => x === c).length > 1 && c !== planillas[i].archivo ? `${c} (${planillas[i].archivo})` : c));
  // El mismo archivo dos veces: ni el nombre las separa.
  return conArchivo.map((c, i) => (conArchivo.indexOf(c) === i ? c : `${c} (${conArchivo.slice(0, i + 1).filter(x => x === c).length})`));
}

export const MOTIVO_PARCIAL = 'vino con la forma cantidad$importe pero una de las dos mitades no se pudo leer';

// "Total", "Totales", "Subtotal", "TOTAL GENERAL": la celda entera, no un texto que la contenga.
const ES_TOTAL = /^(sub[\s-]?)?total(es)?(\s+general(es)?)?\s*:?$/i;

/**
 * ¿Es la fila del total al pie? El rótulo puede estar en cualquier celda, también en la del legajo. Si la fila
 * trae un número de legajo o el nombre de alguien, es un empleado aunque otra celda diga "Total".
 */
function esFilaDeTotal(fila, ancla) {
  const esRotulo = (c) => typeof c === 'string' && ES_TOTAL.test(textoCrudo(c));
  const vacioORotulo = (c) => textoCrudo(c) === '' || esRotulo(c);
  return fila.some(esRotulo) && vacioORotulo(fila[ancla.colLegajo])
    && (ancla.colApellido === null || vacioORotulo(fila[ancla.colApellido]));
}

/**
 * ¿Es la fila de subtotales al pie que no lleva rótulo? Sin legajo ni nombre, sólo números, y cada uno es la suma
 * de su columna. Si uno solo no da, puede ser una novedad sin dueño y se avisa como cualquier fila sin legajo.
 */
function esSumaAlPie(rows, f, filaDatos, ancla, filasDeTotal) {
  const fila = rows[f] || [];
  // Antes que nada: un archivo puede traer miles de filas vacías abajo y sumar cada una congela la pantalla.
  if (!fila.some(c => textoCrudo(c) !== '')) return false;
  if (ancla.colApellido !== null && textoCrudo(fila[ancla.colApellido]) !== '') return false;
  const arriba = rows.slice(filaDatos, f).filter((_, i) => !filasDeTotal.includes(filaDatos + i + 1));
  let columnasQueSuman = 0;
  for (const [c, celda] of fila.entries()) {
    const total = parseValorCelda(celda);
    if (total.vacia) continue;
    if (total.unidadDeclarada !== 'cantidad') return false;
    // Como la suma de Excel: las celdas con "cantidad$importe" son texto y no entran.
    const sumandos = sumandosDe(arriba, c);
    if (!esLaSuma(sumandos, total)) return false;
    // Un cero coincide con cualquier columna vacía, y con un solo sumando la fila puede ser una novedad igual sin dueño.
    if (sumandos.length > 1 && total.cantidad !== 0) columnasQueSuman++;
  }
  return columnasQueSuman >= 2;
}

const sumandosDe = (filas, col) => filas.map(f => parseValorCelda(f?.[col])).filter(v => v.unidadDeclarada === 'cantidad');
const esLaSuma = (sumandos, total) => Math.abs(sumandos.reduce((suma, v) => suma + v.cantidad, 0) - total.cantidad) <= 0.01;

/**
 * ¿Es la fila del total que en la columna del legajo lleva cuántos empleados hay? Leída como un empleado más, duplica
 * todos los totales. Tienen que darse todas: sin nombre cuando todos los de arriba lo tienen y nadie más abajo, el
 * «legajo» igual a la cantidad de empleados y cada número igual a la suma de su columna. Si algo no da, es un empleado.
 * Con un solo sumando por columna puede ser casualidad: hace falta una que sume dos o más, salvo que la fila traiga sólo
 * el conteo.
 */
function esTotalConConteo(rows, f, filaDatos, ancla, empleados, filasDeTotal, columnas) {
  const fila = rows[f] || [];
  if (empleados.length < 2 || toNum(textoSinError(fila[ancla.colLegajo])) !== empleados.length) return false;
  if (textoCrudo(fila[ancla.colApellido]) !== '' || !empleados.every(e => e.apellidoNombre)) return false;
  if (rows.slice(f + 1).some(r => textoSinError(r?.[ancla.colLegajo]) !== '' && textoSinError(r?.[ancla.colApellido]) !== '')) return false;
  const arriba = rows.slice(filaDatos, f).filter((_, i) => !filasDeTotal.includes(filaDatos + i + 1));
  let traeValores = false, haySuma = false;
  for (const { col } of columnas) {
    const total = parseValorCelda(fila[col]);
    if (total.vacia) continue;
    if (total.unidadDeclarada !== 'cantidad') return false;
    const sumandos = sumandosDe(arriba, col);
    if (!esLaSuma(sumandos, total)) return false;
    traeValores = true;
    if (sumandos.length > 1 && total.cantidad !== 0) haySuma = true;
  }
  return haySuma || !traeValores;
}

/**
 * Separa el valor de una celda de concepto.
 *
 * El importador de Axton escribe `cantidad$importe` pegados en una celda
 * (`1$159811,7958`, hasta 12 decimales) — es el formato normal, no un error de
 * tipeo: se vio en Coelsa, Merz, Epiroc, Geopagos y SIASA. También existe el
 * valor suelto, que es una cantidad.
 *
 * Devuelve `{ vacia: true }` si no hay dato (que **no** es cero), `{ error }` si
 * hay algo escrito que no es un número, o `{ cantidad, importe, unidadDeclarada }`.
 */
export function parseValorCelda(v) {
  if (v === null || v === undefined) return { vacia: true };
  if (v instanceof Date) {
    const texto = isNaN(v) ? String(v) : v.toISOString().slice(0, 10);
    return { error: `es una fecha (${texto}), no una novedad`, texto };
  }
  if (typeof v === 'number') {
    return Number.isFinite(v)
      ? { cantidad: v, importe: null, unidadDeclarada: 'cantidad', texto: String(v) }
      : { error: 'no es un número', texto: String(v) };
  }
  const s = String(v).replace(/\u00a0/g, ' ').trim();
  if (s === '') return { vacia: true };
  if (ERROR_EXCEL.test(s)) return { error: `la celda tiene un error de Excel (${s}): la fórmula no dio un resultado`, texto: s };
  if (!isUnreadableAmount(s) && toNum(s) === null) return { vacia: true };   // sólo un guion: no hay novedad

  if (s.includes('$')) {
    const corte    = s.indexOf('$');
    const izq      = s.slice(0, corte).trim();
    const der      = s.slice(corte + 1).trim();
    // El signo puede venir antes de la moneda ("-$500", "($500)"): es del importe, no una cantidad.
    const conSigno = SOLO_SIGNO.test(izq) && numeroDe(der.replace(/\)$/, '')) !== null;
    if (conSigno) return { cantidad: null, importe: toNum(s), unidadDeclarada: 'cantidad_e_importe', texto: s, parcial: false };
    const cantidad = numeroDe(izq);
    const importe  = numeroDe(der);
    if (cantidad === null && importe === null) {
      return { error: `no pude leer ni la cantidad ni el importe de "${s}"`, texto: s };
    }
    return {
      cantidad, importe, unidadDeclarada: 'cantidad_e_importe', texto: s,
      parcial: (cantidad === null && noSeLee(izq)) || (importe === null && noSeLee(der)),
    };
  }

  const n = numeroDe(s);
  if (n === null) return { error: `no es un número: "${s}"`, texto: s };
  return { cantidad: n, importe: null, unidadDeclarada: 'cantidad', texto: s };
}

const SOLO_SIGNO = /^[(+\-\u2010-\u2015\u2212]$/;

/** El número escrito en una celda, o `null` si además trae letras, barras o cualquier otra anotación. */
const numeroDe = (s) => (NO_ES_DE_NUMERO.test(s) ? null : toNum(s));

/** ¿Hay algo escrito que no es un número? Un guion solo es "nada", no algo ilegible. */
const noSeLee = (s) => NO_ES_DE_NUMERO.test(s) || isUnreadableAmount(s);

/**
 * Vista previa del archivo, para la pantalla de confirmación de la carga
 * (`fixedFormat: false` en la ficha del tipo). No sirve el detector genérico:
 * la hoja del importador puede no ser la primera del libro —hay workbooks de
 * hasta 10 hojas, algunas ocultas— y la fila de encabezados no es la 1.
 *
 * Los encabezados que devuelve son los que el analista reconoce: el bloque de
 * identificación con su rótulo, y cada concepto como `código — rótulo`. Si el
 * archivo no tiene la forma esperada, no corta acá: devuelve la fila 1 de la
 * primera hoja y el error sale al parsear, con su mensaje completo.
 *
 * @param {ArrayBuffer} arrayBuffer
 * @returns {{ headers: string[], preview: Array<Array<*>> }}
 */
export function detectHeaders(arrayBuffer) {
  const workbook = leerLibro(arrayBuffer, { type: 'array', cellDates: true });
  try {
    const { nombre, rows, maxCol, ancla, primeraCol } = elegirHoja(workbook, []);
    const { filaCodigos, filaCriollo } = resolverFilasDeEncabezado(rows, ancla, maxCol, nombre);
    const { columnas, columnasSinCodigo, primerConcepto } =
      resolverColumnas(rows, filaCodigos, filaCriollo, ancla, maxCol, []);

    const porColumna = new Map();
    for (const c of columnas)          porColumna.set(c.col, c.rotulo ? `${c.codigo} — ${c.rotulo}` : c.codigo);
    for (const c of columnasSinCodigo) porColumna.set(c.col, c.rotulo ? `${c.rotulo} (sin código)` : '(sin código)');

    const headers = [];
    for (let c = primeraCol; c <= maxCol; c++) {
      headers.push(c < primerConcepto
        ? textoCrudo((rows[ancla.fila] || [])[c])
        : (porColumna.get(c) || ''));
    }

    const filaDatos = Math.max(ancla.fila, filaCodigos) + 1;
    return { headers, preview: rows.slice(filaDatos, filaDatos + 3).map(f => f.slice(primeraCol)) };
  } catch {
    const sheet   = workbook.Sheets[workbook.SheetNames[0]];
    const rawRows = sheet ? XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null }) : [];
    return {
      headers: (rawRows[0] || []).map(h => textoCrudo(h)),
      preview: rawRows.slice(1, 4),
    };
  }
}

// ── Firma del archivo ────────────────────────────────────────────────────────

/**
 * La hoja a leer: la que matchea la firma `ExpNov` y tiene la fila de
 * encabezados. Si ninguna hoja matchea por nombre pero una tiene la fila, se lee
 * ésa y sale como aviso — el nombre de la hoja cambia por cliente y por versión
 * del export, la fila de encabezados no.
 */
function elegirHoja(workbook, avisos) {
  const porFirma = workbook.SheetNames.filter(n => SHEET_EXPNOV_RE.test(n));
  const orden    = [...porFirma, ...workbook.SheetNames.filter(n => !porFirma.includes(n))];

  for (const nombre of orden) {
    const sheet = workbook.Sheets[nombre];
    if (!sheet || !sheet['!ref']) continue;
    // La celda con error vuelve con su texto: vacía acá quiere decir "no tiene esa novedad".
    const rows   = sheetRows(sheet, { errorTexts: true });
    const maxCol = XLSX.utils.decode_range(sheet['!ref']).e.c;
    const ancla  = buscarAncla(rows, maxCol);
    if (!ancla) continue;

    if (!porFirma.includes(nombre)) {
      avisos.push(
        `Ninguna hoja se llama "…ExpNov…": leí "${nombre}", que es la que trae la fila con Legajo y `
        + 'Apellido y Nombres. Verificá que sea el archivo de novedades.'
      );
    }
    const noLeidas = workbook.SheetNames.filter(n => n !== nombre);
    if (noLeidas.length > 0) {
      avisos.push(
        `El archivo trae ${workbook.SheetNames.length} hojas y se leyó sólo "${nombre}". No se leyeron: `
        + noLeidas.map(n => `"${n}"${isHiddenSheet(workbook, n) ? ' (oculta)' : ''}`).join(', ') + '.'
      );
    }
    return { nombre, rows, maxCol, ancla, primeraCol: firstColumn(sheet) };
  }

  throw new Error(
    'No encontré la fila de encabezados del importador de novedades: se esperaba una fila con "Legajo" y '
    + `"Apellido y Nombres" en alguna de las primeras ${MAX_FILAS_PREAMBULO} filas. `
    + `Hojas del archivo: ${workbook.SheetNames.map(n => `"${n}"`).join(', ')}.`
  );
}

/** La fila que contiene `Legajo` y `Apellido y Nombres`, y en qué columnas están. */
function buscarAncla(rows, maxCol) {
  const desdeFila = firstRowWithData(rows);
  for (let f = desdeFila; f < Math.min(rows.length, desdeFila + MAX_FILAS_PREAMBULO); f++) {
    const fila = rows[f];
    if (!fila) continue;
    let colLegajo = null, colApellido = null;
    for (let c = 0; c <= maxCol; c++) {
      const k = normHeader(fila[c]);
      if (!k) continue;
      if (colLegajo === null && (k === 'legajo' || k === 'nro legajo' || k === 'nro. legajo' || k === 'n legajo')) colLegajo = c;
      if (colApellido === null && k.startsWith('apellido')) colApellido = c;
    }
    if (colLegajo !== null && colApellido !== null) return { fila: f, colLegajo, colApellido };
  }
  return null;
}

/**
 * Cuál de las filas pegadas al ancla trae los códigos y cuál el criollo.
 *
 * Las dos variantes existen en archivos reales: los rótulos de identificación
 * pueden estar en la misma fila que los códigos (criollo arriba) o en la fila de
 * criollo (códigos abajo). Se decide contando códigos numéricos a la derecha del
 * legajo, no por posición.
 */
function resolverFilasDeEncabezado(rows, ancla, maxCol, sheetName) {
  const desde = Math.max(ancla.colLegajo, ancla.colApellido) + 1;
  // La fila del ancla gana si trae aunque sea un código: si no, la primera fila
  // de datos —que es toda números— le ganaría por puntaje a la de encabezados en
  // los archivos que no tienen fila de criollo.
  const candidatas = [ancla.fila, ancla.fila + 1, ancla.fila - 1]
    .filter(f => f >= 0 && f < rows.length)
    // Sin códigos en los encabezados, el primer empleado —todo números— quedaba como fila de códigos y se perdía.
    .filter(f => f <= ancla.fila || !esFilaDeEmpleado(rows[f], ancla))
    .map(f => ({ f, puntaje: contarCodigos(rows[f], desde, maxCol) }));

  const mejor = candidatas[0].puntaje > 0
    ? candidatas[0]
    : candidatas.slice(1).reduce((a, b) => (b.puntaje > a.puntaje ? b : a), { f: ancla.fila, puntaje: 0 });
  if (mejor.puntaje === 0) {
    // Sin códigos pero con nombres: el código de cada columna lo pone el analista en el Paso 2.
    if (tieneRotulos(rows[ancla.fila], desde, maxCol) || primeraConNombreArriba(rows, ancla, desde, maxCol) !== null) {
      return { filaCodigos: ancla.fila, filaCriollo: null, sinCodigos: true };
    }
    throw new Error(
      `No encontré la fila de códigos de concepto en la hoja "${sheetName}". Se esperaba, pegada a la fila `
      + `${ancla.fila + 1} (la de "Legajo" y "Apellido y Nombres"), una fila con los códigos; `
      + `a la derecha de la columna ${letraCol(desde - 1)} encontré: `
      + `${muestraDeFila(rows[ancla.fila], desde, maxCol)}.`
    );
  }

  const filaCodigos = mejor.f;
  // La de criollo es la de arriba, y sólo si trae rótulos de verdad: en Coelsa la
  // fila de arriba son totales por concepto (números), no nombres.
  const arriba = filaCodigos - 1;
  const hayCriollo = arriba >= 0 && arriba !== filaCodigos
    && tieneRotulos(rows[arriba], desde, maxCol);

  return { filaCodigos, filaCriollo: hayCriollo ? arriba : null, sinCodigos: false };
}

// «Código», «Cod. 1», «Concepto»: el rótulo de la fila de códigos, que puede estar en la columna del legajo o en la del nombre.
const ROTULO_DE_CODIGOS = /\b(cod(igos?)?|conceptos?)\b/;

/** ¿Es la fila de un empleado y no una de encabezados? Trae un número de legajo o el nombre de alguien. */
function esFilaDeEmpleado(fila, ancla) {
  const legajo = textoSinError(fila?.[ancla.colLegajo]);
  const apellido = textoSinError(fila?.[ancla.colApellido]);
  if ([legajo, apellido].some(t => ROTULO_DE_CODIGOS.test(normHeader(t)))) return false;
  return /\d/.test(legajo) || apellido !== '';
}

/**
 * En una planilla sin códigos, dónde terminan los datos del empleado y empiezan los conceptos: la primera columna con un
 * nombre arriba y nada en la fila de «Legajo», o con un número con # arriba. `null` si la planilla no lo dice.
 */
function primeraConNombreArriba(rows, ancla, desde, maxCol) {
  const arriba = rows[ancla.fila - 1] || [];
  for (let c = desde; c <= maxCol; c++) {
    const t = textoSinError(arriba[c]);
    if (NUMERAL.test(t) || (textoSinError(rows[ancla.fila][c]) === '' && /[a-záéíóúñ]/i.test(t))) return c;
  }
  return null;
}

const hayNumeral = (fila) => (fila || []).some(c => NUMERAL.test(textoCrudo(c)));

/**
 * Las columnas de concepto, separadas en las que tienen código y las que no.
 *
 * El primer concepto es la primera columna a la derecha del legajo con un código
 * numérico — así se banca un bloque de identificación de 3 o de 31 columnas sin
 * asumir nada. De ahí a la derecha, todo es concepto: lo que no trae código sale
 * listado aparte, con su rótulo (D-070).
 */
function resolverColumnas(rows, filaCodigos, filaCriollo, ancla, maxCol, avisos) {
  const codigos = rows[filaCodigos] || [];
  const criollo = filaCriollo === null ? [] : (rows[filaCriollo] || []);
  const desde   = Math.max(ancla.colLegajo, ancla.colApellido) + 1;

  let primerConcepto = null;
  for (let c = desde; c <= maxCol; c++) {
    if (esCodigoNumerico(codigos[c])) { primerConcepto = c; break; }
  }
  if (primerConcepto === null) {
    // Ningún código en toda la planilla. Si los nombres están en la misma fila que «Legajo», nada dice dónde termina la
    // identificación: van todas las columnas y el analista marca las que no son conceptos.
    const primera = primeraConNombreArriba(rows, ancla, desde, maxCol) ?? desde;
    const columnasSinCodigo = [];
    for (let c = primera; c <= maxCol; c++) {
      columnasSinCodigo.push({ col: c, letra: letraCol(c), rotulo: textoSinError(codigos[c]) || textoSinError(rows[ancla.fila - 1]?.[c]), celdasCargadas: 0 });
    }
    return { columnas: [], columnasSinCodigo, primerConcepto: primera };
  }

  const vacioOError = (c) => textoSinError(codigos[c]) === '';

  // El primer concepto puede no ser el primero con código numérico: a su
  // izquierda puede haber un código no numérico (`SAL BAS` en Geopagos) o una
  // columna sin código (`Licencia por ART` en SIASA). Cuando el archivo trae fila
  // de criollo propia, el bloque de identificación se reconoce porque ahí arriba
  // no dice nada: se estira hacia la izquierda mientras haya rótulo.
  if (filaCriollo !== null && filaCriollo !== ancla.fila) {
    while (primerConcepto > desde && textoCrudo(criollo[primerConcepto - 1]) !== '') primerConcepto--;
  } else if (filaCriollo !== null) {
    // Con los códigos abajo de los nombres, los rótulos de identificación también están en la fila de criollo y no
    // separan nada. Lo que separa es la fila de códigos: abajo de "Sector" no hay nada, abajo de "Sueldo" dice
    // `SAL BAS`. Sin esto esa columna desaparecía entera, con sus importes, sin un solo aviso (D-073).
    for (let c = desde; c < primerConcepto; c++) {
      if (!vacioOError(c)) { primerConcepto = c; break; }
    }
  }

  const columnas = [];
  const columnasSinCodigo = [];
  const vistos = new Map();

  for (let c = primerConcepto; c <= maxCol; c++) {
    const bruto  = textoSinError(codigos[c]);
    const rotulo = textoCrudo(criollo[c]);
    const base   = { col: c, letra: letraCol(c), rotulo, celdasCargadas: 0 };

    if (bruto === '') { columnasSinCodigo.push(base); continue; }

    const numerico = esCodigoNumerico(codigos[c]);
    // Un código no numérico existe (`SAL BAS` en Geopagos), pero también existen
    // etiquetas que ocupan el lugar del código sin serlo (`Inicio`/`Fin`,
    // `Informar Cantidad`, `Suma total` en SIASA). Se distingue por dónde está el
    // rótulo: si el archivo trae fila de criollo y esta columna tiene su nombre
    // ahí arriba, lo de abajo es el código; si no, es una columna sin código. En
    // los dos casos el analista lo ve —aviso o listado—, nunca se resuelve en
    // silencio.
    if (!numerico && rotulo === '') { columnasSinCodigo.push({ ...base, rotulo: bruto }); continue; }

    const codigo = numerico ? codigoDe(codigos[c]) : bruto;
    if (!numerico) {
      avisos.push(
        `El código de la columna ${base.letra} ("${rotulo}") no es numérico: "${codigo}". `
        + 'Se lee tal cual; confirmalo contra el manual de conceptos del cliente.'
      );
    }

    const duplicado = vistos.has(codigo);
    if (duplicado) {
      avisos.push(
        `El código ${codigo} aparece en dos columnas: ${vistos.get(codigo)} y ${base.letra}. `
        + 'Si un empleado tiene las dos cargadas, se suman en una sola novedad: revisá que corresponda antes de importar.'
      );
    } else {
      vistos.set(codigo, base.letra);
    }
    columnas.push({ ...base, codigo, duplicado, codigoNoNumerico: !numerico });
  }

  return { columnas, columnasSinCodigo, primerConcepto };
}

/**
 * La metadata de las filas de preámbulo: `Unidad Organizativa / nro / nombre /
 * Fecha` (POP, Red Bull, Coelsa F3) o `Empresa / nombre / Fecha` (Epiroc, Merz,
 * Geopagos). Puede no haber ninguna (en Coelsa la fila 1 son totales).
 */
function leerMetadataArchivo(rows, hastaFila) {
  const out = { unidadOrganizativa: null, empresa: null, fechaArchivo: null };
  for (let f = 0; f < hastaFila; f++) {
    const fila = rows[f] || [];
    for (let c = 0; c < fila.length; c++) {
      const k = normHeader(fila[c]);
      if (k !== 'unidad organizativa' && k !== 'empresa') continue;
      const restos = fila.slice(c + 1).map(textoCrudo).filter(v => v !== '');
      const fecha  = restos.find(esFecha) || null;
      const textos = restos.filter(v => !esFecha(v) && normHeader(v) !== 'fecha');
      if (k === 'unidad organizativa') {
        out.unidadOrganizativa = {
          numero: textos.find(v => /^\d+$/.test(v)) || null,
          nombre: textos.find(v => !/^\d+$/.test(v)) || null,
        };
      } else {
        out.empresa = textos.find(v => !/^\d+$/.test(v)) || null;
      }
      // La fecha se guarda como dato del archivo y nada más: no define el período.
      if (fecha && !out.fechaArchivo) out.fechaArchivo = fecha;
    }
  }
  return out;
}

// ── Helpers ──────────────────────────────────────────────────────────────────

/** Clave de comparación de encabezados: sin acentos, sin espacios duros, minúscula. */
function normHeader(v) {
  return String(v ?? '')
    .replace(/\u00a0/g, ' ')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * El texto de una celda, sin normalizar nada más que el espacio duro. Los legajos
 * salen de acá: crudos, porque quién es el mismo empleado lo decide el control
 * con `makeLegajoKey` (D-038).
 */
function textoCrudo(v) {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return isNaN(v) ? '' : v.toISOString().slice(0, 10);
  return String(v).replace(/\u00a0/g, ' ').trim();
}

/** Igual que `textoCrudo`, pero la celda con error de Excel cuenta como vacía: `#N/D` no es un legajo ni un código. */
function textoSinError(v) {
  const t = textoCrudo(v);
  return ERROR_EXCEL.test(t) ? '' : t;
}

function esCodigoNumerico(v) {
  if (typeof v === 'number') return Number.isInteger(v) && v > 0 && v < 1e10;
  return CODIGO_NUMERICO.test(textoCrudo(v));
}

function codigoDe(v) {
  return typeof v === 'number' ? String(Math.round(v)) : textoCrudo(v);
}

function contarCodigos(fila, desde, hasta) {
  if (!fila) return 0;
  let n = 0;
  for (let c = desde; c <= hasta; c++) if (esCodigoNumerico(fila[c])) n++;
  return n;
}

/** ¿La fila trae rótulos (texto) sobre las columnas de concepto? */
function tieneRotulos(fila, desde, hasta) {
  if (!fila) return false;
  for (let c = desde; c <= hasta; c++) {
    const t = textoCrudo(fila[c]);
    if (t !== '' && !esCodigoNumerico(fila[c]) && !/^-?[\d.,]+$/.test(t)) return true;
  }
  return false;
}

/** Con o sin hora: el importador que baja de Axton trae «26/11/2026 11:17:48». */
function esFecha(v) {
  return /^(\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}-\d{2}-\d{2})( \d{1,2}:\d{2}(:\d{2})?)?$/.test(v);
}

function letraCol(i) {
  return i < 0 ? '' : XLSX.utils.encode_col(i);
}

function rangoDeColumnas(fila, desde, hasta) {
  const out = [];
  for (let c = desde; c <= hasta; c++) out.push({ col: c, letra: letraCol(c), rotulo: textoCrudo(fila?.[c]) });
  return out;
}

/** Las primeras celdas con contenido de una fila, para que el error diga qué encontró. */
function muestraDeFila(fila, desde, hasta) {
  const vistas = [];
  for (let c = desde; c <= hasta && vistas.length < 8; c++) {
    const t = textoCrudo(fila?.[c]);
    if (t !== '') vistas.push(`${letraCol(c)}="${t}"`);
  }
  return vistas.length > 0 ? vistas.join(', ') : '(todo vacío)';
}
