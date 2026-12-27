// Novedades vs Liquidación (N2 de specs/familia-novedades-axton.md, D-070).
//
// Cruza el importador de novedades del período —el mismo que se subió a Axton,
// idealmente el que generó y validó N1— contra lo que efectivamente se liquidó:
// el Tabulado de Axton del período más el reporte "Totales de Concepto". La
// unidad del cruce es legajo + código de concepto, y se comparan cantidad E
// importe cuando los dos lados los traen.
//
// Cuatro reglas que este control no puede romper:
//
// 1. Consolidar por legajo, los TRES lados, con la MISMA clave. El Tabulado
//    trae una fila por liquidación (un legajo hasta 3 veces en POP) y el
//    totalizador una fila por legajo × concepto × liquidación. Si se pisa en vez
//    de sumar, salen diferencias falsas en todo empleado con doble paga: es el
//    bug más caro del repo, arreglado cuatro veces (D-042). La clave la define
//    el cliente y se resuelve una vez por corrida (D-038).
// 2. `null` no es `0`. Una celda vacía del Tabulado no es un cero liquidado, y
//    una columna que el archivo no trae no es una cantidad de cero. La
//    diferencia se calcula sólo si los dos lados son distintos de `null`.
// 3. Lo no comparable no bloquea ni aprueba: se informa con su motivo (D-070).
//    Nada se convierte de horas a días ni al revés (D-065).
// 4. El código de concepto se matchea por CÓDIGO, nunca por rótulo: el criollo
//    cambia entre dos archivos del mismo cliente y del mismo mes (D-039/D-070).
//
// Lo que este control NO hace:
//
// - No arma el importador ni lo controla contra la planilla del cliente: eso es
//   N1 (`novedadesImportador.js`). Acá el importador es el punto de partida.
// - No convierte unidades. Una novedad en horas contra una liquidación en días
//   sale como "no comparable" con el motivo escrito (D-065).
// - No recorre la liquidación entera: el universo del cruce son los conceptos
//   que trajo el importador. El sueldo básico, los aportes y las
//   contribuciones no son novedades, y meterlos daría miles de "sin
//   contraparte" falsas que entierran las que importan.
// - No infiere la cantidad a partir del importe cuando el Tabulado viene sólo
//   con importes: informa que no se pudo comparar.

import { groupRowsByLegajo, sumColumn, lastRow } from './consolidate.js';
import { makeLegajoKey } from '../utils/legajo.js';
import { isDiff } from './tolerance.js';
import { diffStats, coverageFlags } from './semaforo.js';
import { resumenStats } from './resumenStats.js';
import { renderResumenDetalle, renderVerdict, renderTiles, renderIssues, renderChecks, diffBadgeHtml, fmtSigned }
  from '../ui/resultBlocks.js';
import { renderPlanillaPanel } from '../ui/planillaPanel.js';
import { renderFichasPanel } from '../ui/fichaList.js';
import { renderExportMenu } from '../ui/exportMenu.js';
import { loadExcelJS, downloadWorkbook, downloadCsv, copyRowsToClipboard } from '../utils/exportData.js';
import { periodSuffix, periodToLabel } from '../utils/dates.js';
import { periodMismatch, periodMismatchText } from './otroMes.js';
import { enumerar } from '../utils/conceptosExcluidos.js';
import { nombresDeUnidad, CANTIDAD_RARA, PONER_CODIGO_EN_PASO_2 } from '../parsers/expNovParser.js';

/**
 * Config por cliente del control. Devuelve una copia nueva: el editor la muta
 * en el lugar.
 */
export const DEFAULT_NOV_LIQ_CONFIG = () => ({
  // Códigos de concepto que NO se comparan porque la novedad y la liquidación
  // están en unidades distintas (la novedad en horas, el Tabulado en días).
  // Salen como "no comparable" con el motivo declarado — nunca se convierte
  // (D-065).
  conceptosNoComparables: [],
  // Códigos de novedad que por diseño no llegan a la liquidación del mes
  // (informativos, provisiones que el cliente carga para su propio control).
  // Salen como "sin contraparte, esperado" y no cuentan al semáforo.
  conceptosSinLiquidacion: [],
});

// La cantidad no es plata: el monto de diferencia del cliente está en pesos, y
// con $ 100 tres horas de más desaparecerían detrás del umbral. El importe sí
// se mide con `isDiff()`, o sea con el monto que puso el analista (D-069).
const CANTIDAD_EPS = 0.01;

// El redondeo de Meta4/Axton, el piso de todo el repo. Acá se usa para PINTAR
// —¿este número es distinto de cero, hay que darle color?— y no para decidir si
// algo es una diferencia: eso lo decide `isDiff()` con el monto que puso el
// cliente (D-069), y la banda del par ya viene decidida del cruce.
const CENTAVO = 0.01;

const BANDA_LABEL = {
  coincide:        'Coincide',
  difiere:         'Con diferencia',
  no_comparable:   'No comparable',
  sin_contraparte: 'Sin contraparte',
};

export const MOTIVO_LABEL = {
  // No comparable
  unidad_distinta_declarada:                'la novedad y la liquidación están en unidades distintas (marcado en el Paso 2)',
  novedad_en_cantidad_y_tabulado_sin_cantidades: 'la novedad vino en cantidad y el Tabulado no trae columnas de cantidad',
  liquidacion_sin_cantidad:                 'la novedad trae cantidad y la liquidación no informa cantidad para este concepto',
  liquidacion_sin_importe:                  'la novedad trae importe y la liquidación no informa importe para este concepto',
  liquidacion_ilegible:                     'la liquidación tiene algo escrito que no se puede leer como número: corregilo en el archivo',
  sin_dimension_en_comun:                   'no hay una misma medida en los dos lados para comparar',
  // Sin contraparte
  sin_liquidacion_esperada:                 'marcado en el Paso 2 como concepto que no llega a la liquidación',
  legajo_sin_liquidacion:                   'el legajo no aparece en el Tabulado ni en el totalizador del período',
  // No dice "se liquidó en otros legajos": que el Tabulado traiga la columna no
  // prueba que alguien lo haya liquidado, y el control no lo chequea.
  no_liquidado:                             'el Tabulado trae columna para este concepto y este legajo no tiene valor: no se liquidó',
  tabulado_sin_columna_no_liquidado:        'el Tabulado no trae columna para este concepto y el totalizador tampoco lo tiene: no se liquidó',
  no_determinable_sin_totalizador:          'el Tabulado no trae columna para este concepto y sin el totalizador no se puede saber si se liquidó',
  liquidado_sin_novedad:                    'se liquidó y no hay novedad cargada para este concepto',
};

// La misma razón en corto, para la celda de la tabla: la frase larga de arriba no
// entra en una columna y se lee cortada. La larga queda en el Resumen, que es
// donde el analista lee el caso completo.
const MOTIVO_CORTO = {
  unidad_distinta_declarada:                'unidades distintas',
  novedad_en_cantidad_y_tabulado_sin_cantidades: 'Tabulado sin cantidades',
  liquidacion_sin_cantidad:                 'liquidación sin cantidad',
  liquidacion_sin_importe:                  'liquidación sin importe',
  liquidacion_ilegible:                     'valor ilegible en la liquidación',
  sin_dimension_en_comun:                   'sin medida en común',
  sin_liquidacion_esperada:                 'esperado: no llega a la liquidación',
  legajo_sin_liquidacion:                   'legajo sin liquidación en el mes',
  no_liquidado:                             'no se liquidó',
  tabulado_sin_columna_no_liquidado:        'no se liquidó (ni en el totalizador)',
  no_determinable_sin_totalizador:          'falta el totalizador para saberlo',
  liquidado_sin_novedad:                    'liquidado sin novedad',
};

// ── Helpers de cálculo ───────────────────────────────────────────────────────

// Con qué se comparó una novedad, cuando no es «lo que dice la celda contra lo liquidado». Sin esto el
// analista ve un importe que no está escrito en su archivo, o un «coincide» sin nada liquidado.
const COMPARADO_LABEL = {
  sin_signo:       'comparada como importe: en el importador está sin signo pesos y es igual al importe liquidado',
  es_plata:        'comparada como importe: en el importador está sin signo pesos, y en otros legajos este concepto es plata',
  cantidad_por_importe: 'el importe pedido es la cantidad por el importe de la celda',
  cero:            'se pidió cero y no hay nada liquidado',
};

/** Suma que respeta `null`: si ninguna fila trajo dato, el total es `null`, no `0`. */
function sumaNullable(valores) {
  let total = null;
  for (const v of valores) {
    if (v === null || v === undefined) continue;
    total = (total ?? 0) + v;
  }
  return total;
}

/**
 * Lo que pide una celda `cantidad$importe`: el importe es el de UNA unidad, y Axton liquida cantidad por importe. Axton
 * corta el unitario en cuatro decimales sin redondear: con los doce que trae el archivo, 180 días quedan a dos centavos.
 * Antes de cortar se compensa el ruido de la cuenta: 10.399.303,79 por 10.000 da un número apenas más chico, y 10.399.303,79 quedaba
 * en 10.399.303,7899.
 */
const multiplica = (r) => r.cantidad !== null && r.cantidad !== undefined && r.cantidad !== 1
  && r.importe !== null && r.importe !== undefined;
const SIN_RUIDO = 1 + 4e-16;
const importePedido = (r) => (multiplica(r)
  ? r.cantidad * (Math.trunc(r.importe * 1e4 * SIN_RUIDO) / 1e4)
  : r.importe ?? null);

/** Una celda con un cero escrito. La vacía no llega hasta acá, y de la que no se leyó entera se ocupa `ilegiblesNov`. */
const pideCero = (r) => !r.cantidad && !r.importe && (r.cantidad ?? r.importe ?? null) !== null;

/**
 * Clave con la que se cruza un código de concepto entre los tres archivos. El
 * ExpNov emite `'1000'` desde una celda numérica y `'0100'` desde una de texto;
 * el Tabulado emite el grupo de dígitos del encabezado tal cual. Sin
 * normalizar, un concepto entero cae en "sin contraparte" de un lado y en
 * "liquidado sin novedad" del otro: dos bandas llenas y ninguna diferencia
 * real. Los ceros a la izquierda se sacan sólo si el código es enteramente
 * numérico, igual criterio que la clave de legajo (D-038).
 */
export function claveConcepto(codigo) {
  const s = String(codigo ?? '').replace(/\u00a0/g, ' ').trim();
  if (!s) return '';
  // Los ceros se sacan con regex y no con Number(): un código largo perdería
  // precisión al pasar por float.
  return /^\d+$/.test(s) ? s.replace(/^0+(?=\d)/, '') : s.toUpperCase();
}

// Un solo formateador para toda la pantalla. `toLocaleString` con opciones
// construye uno nuevo en cada llamada, y la tabla del Detalle tiene seis celdas
// numéricas por fila: medido sobre una nómina de 900 legajos, eso son 5,7
// segundos de navegador congelado contra 0,13 reusando el formateador.
const NUM_FMT = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Número para pantalla; `'—'` cuando no hay dato (que no es cero). */
function fmtNum(v) {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return NUM_FMT.format(v);
}

// ── El cruce ─────────────────────────────────────────────────────────────────

/**
 * `primaryRows` son las novedades del importador (una fila por celda cargada,
 * las emite `parseExpNov`). El Tabulado de Axton y el totalizador llegan por
 * `mapping`, como todo archivo adicional: el wizard aplana `<key>Rows` y
 * `<key>Meta` por cada uno.
 */
export function runNovedadesLiquidacion(novRows, _tabRows, mapping = {}) {
  const cfg = { ...DEFAULT_NOV_LIQ_CONFIG(), ...(mapping.novLiqConfig || {}) };

  // La clave de legajo es del cliente y va IGUAL a los tres lados del cruce
  // (D-038/D-042). Una sola vez por corrida.
  const keyFn = makeLegajoKey(mapping.legajoKeyMode);

  const novMeta = mapping.importadorMeta || {};
  const tabMeta = mapping.tabAxtonMeta || {};
  const tabRows = mapping.tabAxtonRows || [];
  const totRows = mapping.totalizadorRows || null;
  const totMeta = mapping.totalizadorMeta || null;
  const totalizadorCargado = Array.isArray(totRows) && totRows.length > 0;

  const novedades = Array.isArray(novRows) ? novRows : [];
  const avisosControl = [];

  // ── Cortes tempranos: mensaje para el analista, no una excepción ───────────
  if (!novedades.length) {
    return {
      error: 'El importador de novedades no trae ninguna novedad cargada: todas las celdas de '
        + 'concepto están vacías, o ninguna columna tiene código de concepto. Revisá que el archivo '
        + 'sea el importador del período. Si le faltan los códigos, ponéselos en el Excel y volvé a subirlo.',
    };
  }
  if (!tabRows.length) {
    return {
      error: 'El Tabulado de Axton no trae ninguna liquidación: no hay con qué comparar las '
        + 'novedades. Revisá que el archivo sea el Tabulado del mismo período.',
    };
  }

  // ── Lado 1: el importador ─────────────────────────────────────────────────
  const nombrePorLegajo = new Map();
  for (const e of (novMeta.empleados || [])) {
    const k = keyFn(e.legajo);
    if (k && !nombrePorLegajo.has(k)) nombrePorLegajo.set(k, e.apellidoNombre || '');
  }

  // Rótulo en criollo por código, para que la tabla se lea. Es sólo pantalla:
  // el cruce nunca mira el rótulo.
  const rotuloPorClave = new Map();
  for (const c of (novMeta.columnas || [])) {
    const k = claveConcepto(c.codigo);
    if (k && c.rotulo && !rotuloPorClave.has(k)) rotuloPorClave.set(k, c.rotulo);
  }

  // De qué empleado es cada valor ilegible: el lector da la fila, y la fila tiene el legajo.
  // Con varios importadores juntos, la misma fila está en todos: la clave lleva también de cuál es.
  const lugar = (x) => `${x.planilla ?? 0}|${x.fila}`;
  const legajoPorFila = new Map((novMeta.empleados || []).map(e => [lugar(e), e.legajo]));
  const ilegiblesNov = new Set((novMeta.noParseables || []).map(v => `${keyFn(legajoPorFila.get(lugar(v)))}|${claveConcepto(v.codigo)}`));

  const nov = new Map();               // clave legajo → Map(claveConcepto → valores)
  const literalPorClave = new Map();   // clave legajo → legajo tal como lo escribió el cliente
  const literalConceptoPorClave = new Map();
  const legajosEscritosDeVariasFormas = [];

  for (const [clave, group] of groupRowsByLegajo(novedades, 'legajo', { keyFn })) {
    const literales = [...new Set(group.map(r => String(r.legajo)))];
    if (literales.length > 1) {
      legajosEscritosDeVariasFormas.push({ clave, literales });
    }
    literalPorClave.set(clave, literales[0]);

    const porConcepto = new Map();
    for (const r of group) {
      const k = claveConcepto(r.codigo);
      if (!k) continue;
      if (!literalConceptoPorClave.has(k)) literalConceptoPorClave.set(k, String(r.codigo));
      if (!porConcepto.has(k)) porConcepto.set(k, {
        cantidad: null, importe: null, unidadDeclarada: null, celdas: 0, literales: new Set(),
        // Las celdas sin signo pesos aparte: pueden ser plata mal escrita, y se sabe recién contra lo liquidado.
        sinSigno: null, cantidadConSigno: null, multiplica: false, parcial: false,
        // Con otra celda que no se pudo leer no se sabe si pidió cero.
        todoCero: !ilegiblesNov.has(`${clave}|${k}`),
      });
      const acc = porConcepto.get(k);
      acc.cantidad = sumaNullable([acc.cantidad, r.cantidad]);
      acc.importe = sumaNullable([acc.importe, importePedido(r)]);
      if (r.importe === null || r.importe === undefined) acc.sinSigno = sumaNullable([acc.sinSigno, r.cantidad]);
      else acc.cantidadConSigno = sumaNullable([acc.cantidadConSigno, r.cantidad]);
      if (multiplica(r)) acc.multiplica = true;
      if (r.parcial) acc.parcial = true;
      if (!pideCero(r)) acc.todoCero = false;
      acc.unidadDeclarada = r.unidadDeclarada || acc.unidadDeclarada;
      acc.celdas += 1;
      acc.literales.add(String(r.codigo));
    }
    nov.set(clave, porConcepto);
  }

  // Dos códigos escritos distinto que colapsan en la misma clave dentro del
  // mismo archivo: se cruzan juntos y se avisa (no se calla, no se traba).
  const colapsados = new Set();
  for (const porConcepto of nov.values()) {
    for (const [k, v] of porConcepto) {
      if (v.literales.size > 1) colapsados.add(`${k}: ${[...v.literales].join(', ')}`);
    }
  }
  if (colapsados.size) {
    avisosControl.push(
      `En el importador, ${colapsados.size} código${colapsados.size === 1 ? '' : 's'} de concepto `
      + `aparece${colapsados.size === 1 ? '' : 'n'} escrito de más de una forma y se cruzó como uno solo `
      + `(${[...colapsados].slice(0, 5).join(' · ')}${colapsados.size > 5 ? ' …' : ''}).`
    );
  }
  if (legajosEscritosDeVariasFormas.length) {
    avisosControl.push(
      `${legajosEscritosDeVariasFormas.length} legajo${legajosEscritosDeVariasFormas.length === 1 ? '' : 's'} `
      + 'del importador está escrito de más de una forma y se consolidó como uno solo '
      + `(${legajosEscritosDeVariasFormas.slice(0, 5).map(l => l.literales.map(x => `"${x}"`).join(' / ')).join(' · ')}`
      + `${legajosEscritosDeVariasFormas.length > 5 ? ' …' : ''}).`
    );
  }

  // El universo del cruce: los conceptos del importador. Ver el comentario de
  // cabecera — recorrer la liquidación entera daría miles de filas falsas.
  const universo = [];
  const universoSet = new Set();
  for (const porConcepto of nov.values()) {
    for (const k of porConcepto.keys()) {
      if (!universoSet.has(k)) { universoSet.add(k); universo.push(k); }
    }
  }

  // ── Lado 2: el Tabulado de Axton ──────────────────────────────────────────
  // Un código repetido en dos columnas viaja como `<codigo>__2`: hay que sumar
  // TODAS las columnas del mismo código base o el importe liquidado sale corto
  // y toda la nómina difiere por el mismo delta.
  const cantidadesEnTabulado = tabMeta.cantidadesDisponibles === true;
  const colsPorConcepto = new Map();   // claveConcepto → { cant: [], imp: [], nombre }
  for (const c of (tabMeta.conceptos || [])) {
    const k = claveConcepto(c.codigoBase ?? c.codigo);
    if (!k) continue;
    if (!colsPorConcepto.has(k)) colsPorConcepto.set(k, { cant: [], imp: [], nombre: c.nombre || '' });
    const entry = colsPorConcepto.get(k);
    if (c.keyImp) entry.imp.push(c.keyImp);
    // Las columnas de cantidad se cargan sólo si el archivo las trae: en la
    // variante sólo-Imp la metadata igual publica el `keyCant` que tendría,
    // pero ninguna fila la tiene (D-065).
    if (cantidadesEnTabulado && c.keyCant) entry.cant.push(c.keyCant);
  }

  const tabPorLegajo = groupRowsByLegajo(tabRows, 'legajo', { keyFn });

  /** ¿Alguna liquidación del legajo trae en ese concepto algo que no se pudo leer? El total no se conoce (D-184). */
  function tabIlegible(clave, k, dim) {
    const cols = colsPorConcepto.get(k)?.[dim] || [];
    return (tabPorLegajo.get(clave) || []).some(row => row.sinLeer?.some(key => cols.includes(key)));
  }

  /** Suma la dimensión de un concepto para un legajo, sobre TODAS sus columnas. */
  function tabValor(clave, k, dim) {
    const group = tabPorLegajo.get(clave);
    if (!group) return null;
    const cols = colsPorConcepto.get(k);
    if (!cols) return null;
    let total = null;
    for (const col of cols[dim]) total = sumaNullable([total, sumColumn(group, col)]);
    return total;
  }

  // ── Lado 3: el totalizador ────────────────────────────────────────────────
  const cantidadesEnTotalizador = totalizadorCargado && totMeta?.cantidadDisponible === true;
  const tot = new Map();   // clave legajo → Map(claveConcepto → { cantidad, importe, filas })
  if (totalizadorCargado) {
    for (const [clave, group] of groupRowsByLegajo(totRows, 'legajo', { keyFn })) {
      const porConcepto = new Map();
      // El legajo tal como lo escribió el cliente, para la fila que sólo existe
      // en el totalizador. Va como propiedad del Map y no como una entrada más,
      // así no se confunde con un código de concepto.
      porConcepto.literalLegajo = String(group[0]?.legajo ?? clave);
      for (const r of group) {
        const k = claveConcepto(r.codigo);
        if (!k) continue;
        if (!porConcepto.has(k)) porConcepto.set(k, { cantidad: null, importe: null, filas: 0 });
        const acc = porConcepto.get(k);
        acc.importe = sumaNullable([acc.importe, r.importe]);
        // La clave `cantidad` no existe en la fila cuando el reporte no trae la
        // columna: no es 0 y no es null, la clave no está.
        if (cantidadesEnTotalizador) acc.cantidad = sumaNullable([acc.cantidad, r.cantidad ?? null]);
        for (const m of r.sinLeer || []) (acc.sinLeer ||= new Set()).add(m);
        acc.filas += 1;
      }
      tot.set(clave, porConcepto);
    }
  }

  /** Lo liquidado de un legajo en un concepto, medida por medida, y si hay algo que no se pudo leer. */
  function liquidadoDe(clave, k) {
    const sumaCant = tabValor(clave, k, 'cant');
    const sumaImp = tabValor(clave, k, 'imp');
    // Con una liquidación ilegible la suma es un parcial: no se compara. El totalizador, si está, trae el dato.
    const tabCant = tabIlegible(clave, k, 'cant') ? null : sumaCant;
    const tabImp = tabIlegible(clave, k, 'imp') ? null : sumaImp;
    const t = tot.get(clave)?.get(k) || null;
    const totCant = t && !t.sinLeer?.has('cantidad') ? (t.cantidad ?? null) : null;
    const totImp = t && !t.sinLeer?.has('importe') ? (t.importe ?? null) : null;

    // Precedencia por dimensión: el Tabulado primero, el totalizador después.
    // Se mira `!== null` y no truthiness: un cero explícito del Tabulado ES
    // dato y gana.
    const liqCant = tabCant !== null ? { v: tabCant, origen: 'tabulado' }
      : totCant !== null ? { v: totCant, origen: 'totalizador' }
        : { v: null, origen: null };
    const liqImp = tabImp !== null ? { v: tabImp, origen: 'tabulado' }
      : totImp !== null ? { v: totImp, origen: 'totalizador' }
        : { v: null, origen: null };
    const hayLiq = liqCant.v !== null || liqImp.v !== null || sumaCant !== null || sumaImp !== null;
    const ilegible = (dim, valor) => valor === null
      && (tabIlegible(clave, k, dim) || Boolean(t?.sinLeer?.has(dim === 'cant' ? 'cantidad' : 'importe')));
    const hayIlegible = ilegible('cant', liqCant.v) || ilegible('imp', liqImp.v);
    return { t, liqCant, liqImp, hayLiq, hayIlegible, ilegible };
  }

  // ── Plata sin signo pesos ─────────────────────────────────────────────────
  // Se lee como cantidad. Si el número es igual al importe liquidado y no a la cantidad, es plata y coincide: se pide
  // igualdad al centavo, no el monto del cliente. Desde 1.000, como en el Importador (D-176): 30 horas y $ 30 no son lo mismo.
  const cantidadIgual = (n, l) => l.liqCant.v !== null && Math.abs(n.cantidad - l.liqCant.v) <= CANTIDAD_EPS;
  const comoImporte = (n) => sumaNullable([n.importe, n.sinSigno]);
  const puedeSerPlata = (n, l) => Math.abs(n.sinSigno ?? 0) >= CANTIDAD_RARA && !n.parcial && !l.hayIlegible
    && l.liqImp.v !== null && !cantidadIgual(n, l);
  const esElImporte = (n, l) => puedeSerPlata(n, l) && Math.abs(comoImporte(n) - l.liqImp.v) <= CENTAVO;

  // El concepto que para algún legajo es plata y para ninguno es cantidad, es plata para todos: al que no le da igual le
  // liquidaron otra cosa, y eso es una diferencia y no «sin una medida en común».
  const sonPlata = new Set(), sonCantidad = new Set();
  for (const [clave, porConcepto] of nov) {
    for (const [k, n] of porConcepto) {
      if (!n.sinSigno) continue;
      const l = liquidadoDe(clave, k);
      if (esElImporte(n, l)) sonPlata.add(k);
      else if (cantidadIgual(n, l)) sonCantidad.add(k);
    }
  }

  // ── Los legajos del cruce ─────────────────────────────────────────────────
  // Los del importador, más los que aparecen liquidados con algún concepto del
  // universo sin tener novedad cargada (la banda "liquidado sin novedad").
  const legajos = [...nov.keys()];
  const enNov = new Set(legajos);
  for (const [clave, group] of tabPorLegajo) {
    if (enNov.has(clave)) continue;
    const tieneAlgo = universo.some(k => tabValor(clave, k, 'imp') !== null || tabValor(clave, k, 'cant') !== null
      || tabIlegible(clave, k, 'imp') || tabIlegible(clave, k, 'cant'));
    if (!tieneAlgo) continue;
    legajos.push(clave);
    enNov.add(clave);
    // El legajo tal como lo escribió el cliente y su nombre salen del Tabulado:
    // sin esto, la fila "liquidado sin novedad" sale con la clave normalizada
    // —sin los ceros a la izquierda— y sin nombre, y el analista no la encuentra
    // filtrando por el número que tiene en su archivo.
    const ficha = lastRow(group);
    if (ficha) {
      literalPorClave.set(clave, String(ficha.legajo ?? clave));
      if (ficha.apellido_nombre) nombrePorLegajo.set(clave, ficha.apellido_nombre);
    }
  }
  for (const [clave, porConcepto] of tot) {
    if (enNov.has(clave)) continue;
    const tieneAlgo = universo.some(k => porConcepto.has(k));
    if (!tieneAlgo) continue;
    legajos.push(clave);
    enNov.add(clave);
    if (!literalPorClave.has(clave)) literalPorClave.set(clave, porConcepto.literalLegajo || clave);
  }

  const noComparablesCfg = new Set((cfg.conceptosNoComparables || []).map(claveConcepto).filter(Boolean));
  const sinLiquidacionCfg = new Set((cfg.conceptosSinLiquidacion || []).map(claveConcepto).filter(Boolean));

  // ── El cruce, par por par ─────────────────────────────────────────────────
  const filas = [];
  const legajosConDif = new Set();
  const legajosNoComparables = new Set();
  const legajosConCruce = new Set();
  const legajosComparados = new Set();   // el legajo tuvo al menos un par realmente comparado
  const legajosConAlgoSinResolver = new Set();   // …y al menos un par que no se pudo comparar y no era esperado

  for (const clave of legajos) {
    const delNov = nov.get(clave);
    const delTot = tot.get(clave);
    const legajoEnLiquidacion = tabPorLegajo.has(clave) || (delTot !== undefined);

    for (const k of universo) {
      const n = delNov?.get(k) || null;
      const hayNov = !!n && (n.cantidad !== null || n.importe !== null);

      const { t, liqCant, liqImp, hayLiq, hayIlegible, ilegible } = liquidadoDe(clave, k);

      if (!hayNov && !hayLiq && !hayIlegible) continue;   // el par no existe: no se emite fila

      const fila = {
        legajo: literalPorClave.get(clave) || clave,
        clave,
        nombre: nombrePorLegajo.get(clave) || '',
        codigo: literalConceptoPorClave.get(k) || k,
        claveConcepto: k,
        rotulo: rotuloPorClave.get(k) || colsPorConcepto.get(k)?.nombre || '',
        novCantidad: n ? n.cantidad : null,
        novImporte: n ? n.importe : null,
        novUnidadDeclarada: n ? n.unidadDeclarada : null,
        novCeldas: n ? n.celdas : 0,
        liqCantidad: liqCant.v,
        liqCantidadOrigen: liqCant.origen,
        liqImporte: liqImp.v,
        liqImporteOrigen: liqImp.origen,
        tabLiquidaciones: tabPorLegajo.get(clave)?.length || 0,
        totFilas: t ? t.filas : 0,
        difCantidad: null,
        difImporte: null,
        banda: null,
        motivo: null,
        lado: null,
        parcial: false,
        ...(n?.multiplica ? { comparado: 'cantidad_por_importe' } : {}),
      };
      legajosConCruce.add(clave);

      // No se sabe si se liquidó, ni cuánto: ni diferencia ni aprobado.
      if (hayIlegible && !hayLiq && !(hayNov && (noComparablesCfg.has(k) || sinLiquidacionCfg.has(k)))) {
        fila.banda = 'no_comparable';
        fila.motivo = 'liquidacion_ilegible';
        legajosNoComparables.add(clave);
        legajosConAlgoSinResolver.add(clave);
        filas.push(fila);
        continue;
      }

      if (hayNov && !hayLiq) {
        fila.banda = 'sin_contraparte';
        fila.lado = 'solo_novedad';
        fila.motivo = sinLiquidacionCfg.has(k) ? 'sin_liquidacion_esperada'
          : !legajoEnLiquidacion ? 'legajo_sin_liquidacion'
            : colsPorConcepto.has(k) ? 'no_liquidado'
              : totalizadorCargado ? 'tabulado_sin_columna_no_liquidado'
                : 'no_determinable_sin_totalizador';
        // Un cero pedido y nada liquidado es lo mismo. Sólo si se sabe que no se liquidó.
        if (n.todoCero && ['no_liquidado', 'tabulado_sin_columna_no_liquidado'].includes(fila.motivo)) {
          Object.assign(fila, { banda: 'coincide', lado: null, motivo: null, comparado: 'cero' });
          legajosComparados.add(clave);
          filas.push(fila);
          continue;
        }
        if (fila.motivo !== 'sin_liquidacion_esperada') {
          legajosConDif.add(clave);
          legajosConAlgoSinResolver.add(clave);
        }
        filas.push(fila);
        continue;
      }

      if (!hayNov && hayLiq) {
        fila.banda = 'sin_contraparte';
        fila.lado = 'solo_liquidacion';
        fila.motivo = 'liquidado_sin_novedad';
        legajosConDif.add(clave);
        legajosConAlgoSinResolver.add(clave);
        filas.push(fila);
        continue;
      }

      // Los dos lados traen algo. ¿Se pueden comparar?
      if (noComparablesCfg.has(k)) {
        fila.banda = 'no_comparable';
        fila.motivo = 'unidad_distinta_declarada';
        legajosNoComparables.add(clave);
        legajosConAlgoSinResolver.add(clave);
        filas.push(fila);
        continue;
      }

      const l = { liqCant, liqImp, hayIlegible };
      const mismoImporte = esElImporte(n, l);
      if (mismoImporte || (sonPlata.has(k) && !sonCantidad.has(k) && puedeSerPlata(n, l))) {
        const novImporte = comoImporte(n);
        const difImporte = novImporte - liqImp.v;
        const difiere = !mismoImporte && isDiff(difImporte);
        Object.assign(fila, {
          banda: difiere ? 'difiere' : 'coincide', comparado: mismoImporte ? 'sin_signo' : 'es_plata',
          novCantidad: n.cantidadConSigno, novImporte, difImporte,
        });
        if (difiere) legajosConDif.add(clave);
        legajosComparados.add(clave);
        filas.push(fila);
        continue;
      }

      const comparaCantidad = n.cantidad !== null && liqCant.v !== null;
      const comparaImporte = n.importe !== null && liqImp.v !== null;

      if (!comparaCantidad && !comparaImporte) {
        fila.banda = 'no_comparable';
        fila.motivo = hayIlegible ? 'liquidacion_ilegible' : (n.importe === null && !cantidadesEnTabulado && !cantidadesEnTotalizador)
          ? 'novedad_en_cantidad_y_tabulado_sin_cantidades'
          : (n.cantidad !== null && liqCant.v === null) ? 'liquidacion_sin_cantidad'
            : (n.importe !== null && liqImp.v === null) ? 'liquidacion_sin_importe'
              : 'sin_dimension_en_comun';
        legajosNoComparables.add(clave);
        legajosConAlgoSinResolver.add(clave);
        filas.push(fila);
        continue;
      }

      // Lo que pide la novedad y del otro lado no se pudo leer: la otra medida puede cerrar, pero ésta no se miró.
      if ((n.cantidad !== null && ilegible('cant', liqCant.v)) || (n.importe !== null && ilegible('imp', liqImp.v))) fila.sinLeer = true;
      if (comparaCantidad) fila.difCantidad = n.cantidad - liqCant.v;
      if (comparaImporte) fila.difImporte = n.importe - liqImp.v;

      // El importe mide con el monto de diferencia del cliente (D-069); la
      // cantidad, al centésimo, porque no es plata.
      const difiereImporte = fila.difImporte !== null && isDiff(fila.difImporte);
      const difiereCantidad = fila.difCantidad !== null && Math.abs(fila.difCantidad) > CANTIDAD_EPS;
      fila.banda = (difiereImporte || difiereCantidad) ? 'difiere' : 'coincide';
      // Comparado por una sola medida existiendo la otra de un solo lado: no es
      // una aprobación completa, y la pantalla lo dice.
      fila.parcial = (comparaCantidad !== comparaImporte)
        && ((n.cantidad !== null) !== (liqCant.v !== null) || (n.importe !== null) !== (liqImp.v !== null));
      if (fila.banda === 'difiere') legajosConDif.add(clave);
      legajosComparados.add(clave);
      filas.push(fila);
    }
  }

  // Un legajo del que no se pudo comparar NADA no está aprobado: entra al
  // numerador del semáforo aunque no tenga ninguna diferencia. Verde ahí sería
  // decir "está bien" sobre algo que nunca se miró.
  //
  // Excepción: el legajo cuyas novedades son TODAS conceptos que el analista
  // declaró como "no llega a la liquidación". Ahí no hay nada que comparar por
  // decisión suya, no por un hueco del archivo, y meterlo al numerador pintaría
  // rojo toda la nómina por una columna informativa.
  const legajosSoloEsperados = new Set();
  for (const clave of legajosConCruce) {
    if (!legajosConAlgoSinResolver.has(clave)) legajosSoloEsperados.add(clave);
  }
  const legajosSinNadaComparado = [];
  for (const clave of legajosConCruce) {
    if (legajosComparados.has(clave)) continue;
    if (legajosSoloEsperados.has(clave)) continue;
    legajosSinNadaComparado.push(clave);
  }

  // ── Lo que no entró al cruce, con nombre ──────────────────────────────────
  const columnasSinCodigo = (novMeta.columnasSinCodigo || [])
    .filter(c => (c.celdasCargadas || 0) > 0)
    .map(c => ({ letra: c.letra, archivo: c.archivo, rotulo: c.rotulo || '', celdas: c.celdasCargadas || 0 }));
  const celdasSinCodigoTotal = columnasSinCodigo.reduce((a, c) => a + c.celdas, 0);

  // Conceptos del importador sin columna propia en el Tabulado: el universo del
  // motivo "el Tabulado no lo muestra". Con el totalizador cargado se puede
  // decir si igual se liquidaron.
  const conceptosSinColumnaEnTabulado = universo
    .filter(k => !colsPorConcepto.has(k))
    .map((k) => {
      let liquidado = null;
      if (totalizadorCargado) {
        liquidado = [...tot.values()].some(porConcepto => porConcepto.has(k));
      }
      return {
        codigo: literalConceptoPorClave.get(k) || k,
        rotulo: rotuloPorClave.get(k) || '',
        liquidadoEnTotalizador: liquidado,
      };
    });

  if (conceptosSinColumnaEnTabulado.length && !totalizadorCargado) {
    avisosControl.push(
      `${conceptosSinColumnaEnTabulado.length} concepto${conceptosSinColumnaEnTabulado.length === 1 ? '' : 's'} `
      + `del importador no tiene${conceptosSinColumnaEnTabulado.length === 1 ? '' : 'n'} columna propia en el Tabulado. `
      + 'Sin el reporte de Totales de Concepto no se puede saber si se liquidaron o si el Tabulado no los muestra.'
    );
  }

  const conceptosCruzados = new Set(filas.map(f => f.claveConcepto)).size;
  const difiere = filas.filter(f => f.banda === 'difiere');
  const stats = diffStats(difiere, [{ key: 'difImporte', get: f => f.difImporte }],
    (f) => `Legajo ${f.legajo} — concepto ${f.codigo}`);

  const cuenta = { coincide: 0, difiere: 0, no_comparable: 0, sin_contraparte: 0 };
  for (const f of filas) cuenta[f.banda] += 1;

  // El período que declara cada archivo. El importador nunca lo declara (la
  // fecha de su fila 1 puede ser la de la plantilla original), así que el
  // período lo pone el analista en el selector de la app.
  const periodoTabulado = tabMeta.periodo || null;
  const periodoTotalizador = totMeta?.periodo || null;

  const legajosParaRevisar = new Set([...legajosConDif, ...legajosSinNadaComparado]);

  // Cuántos legajos del importador están además en la liquidación. Con cero, lo más probable es que uno de los
  // archivos sea de otra empresa, y eso se dice así en vez de listar toda la nómina como diferencia.
  const legajosEnComun = [...nov.keys()].filter(k => tabPorLegajo.has(k) || tot.has(k)).length;
  // Y archivo por archivo: con uno bueno alcanza para que todo coincida, y el que es de otra empresa pasaría sin que
  // nadie lo note. Al que no trajo ningún legajo no se le puede pedir que los tenga en común.
  const archivosSinLegajosEnComun = nov.size === 0 ? []
    : [['el Tabulado de Axton', tabPorLegajo], ['el Totales de Concepto', tot]]
      .filter(([, porLegajo]) => porLegajo.size > 0 && ![...nov.keys()].some(k => porLegajo.has(k)))
      .map(([archivo]) => archivo);
  // De qué unidad organizativa es cada legajo, cuando se cargó un importador por unidad (D-175).
  const importadores = novMeta.planillas || [];
  const unidades = nombresDeUnidad(importadores);
  const unidadPorLegajo = {};
  const anotarUnidad = ({ legajo, planilla }) => {
    const clave = keyFn(legajo);
    const suyas = unidadPorLegajo[clave] || [];
    if (!suyas.includes(unidades[planilla])) unidadPorLegajo[clave] = [...suyas, unidades[planilla]];
  };
  if (importadores.length > 1) {
    novedades.forEach(anotarUnidad);
    // En dos importadores las novedades se suman, como en Axton. Si es el mismo cargado dos veces, salen al doble.
    const enVarios = Object.values(unidadPorLegajo).filter(u => u.length > 1);
    if (enVarios.length) {
      avisosControl.push(`${enVarios.length} legajo${enVarios.length === 1 ? ' trae' : 's traen'} novedades en más de un importador `
        + `(${[...new Set(enVarios.flat())].join(', ')}) y se sumaron. Si cargaste dos veces el mismo, quitá uno y volvé a ejecutar.`);
    }
    // El que está en la lista de una unidad sin ninguna novedad, también es de esa unidad.
    (novMeta.empleados || []).filter(e => !unidadPorLegajo[keyFn(e.legajo)]).forEach(anotarUnidad);
  }

  return {
    period: mapping.period || '',
    periodoTabulado,
    periodoTotalizador,
    empresa: novMeta.empresa || tabMeta.empresa || null,
    unidadOrganizativa: novMeta.unidadOrganizativa || null,
    ...(importadores.length > 1 ? { importadores: importadores.map(i => i.archivo), unidadPorLegajo } : {}),
    sheetNameImportador: novMeta.sheetName || null,
    sheetNameTabulado: tabMeta.sheetName || null,
    formatoTabulado: tabMeta.formato || null,

    cantidadesEnTabulado,
    cantidadesEnTotalizador,
    totalizadorCargado,
    conceptosSinColumnaEnTabulado,

    filas,
    columnasSinCodigo,
    celdasSinCodigoTotal,
    noParseables: (novMeta.noParseables || []).map(n => ({
      fila: n.fila, archivo: n.archivo, letraCol: n.letraCol, codigo: n.codigo, texto: n.texto, motivo: n.motivo,
      legajo: legajoPorFila.get(lugar(n)) ?? null,
    })),
    filasSinLegajoImportador: novMeta.filasSinLegajo || [],
    legajosEscritosDeVariasFormas,
    legajosSinNadaComparado,
    totalesQueNoCierran: tabMeta.totalesQueNoCierran || [],

    avisos: [
      ...(novMeta.avisos || []).map(a => `Importador: ${a.replace(PONER_CODIGO_EN_PASO_2, 'Ponele el código a cada una en el Excel y volvé a subirlo.')}`),
      ...(tabMeta.avisos || []).map(a => `Tabulado: ${a}`),
      ...((totMeta?.avisos || []).map(a => `Totales de Concepto: ${a}`)),
      ...avisosControl,
    ],

    summary: {
      legajos: legajosConCruce.size,
      legajosEnComun,
      archivosSinLegajosEnComun,
      pares: filas.length,
      coincide: cuenta.coincide,
      difiere: cuenta.difiere,
      noComparable: cuenta.no_comparable,
      sinContraparte: cuenta.sin_contraparte,
      soloEnImportador: filas.filter(x => x.lado === 'solo_novedad').length,
      soloEnLiquidacion: filas.filter(x => x.lado === 'solo_liquidacion').length,
      paresComparados: cuenta.coincide + cuenta.difiere,
      parciales: filas.filter(f => f.parcial).length,
      legajosConDiferencia: legajosConDif.size,
      legajosSinNadaComparado: legajosSinNadaComparado.length,
      legajosParaRevisar: legajosParaRevisar.size,
      legajosNoComparables: legajosNoComparables.size,
      conceptosImportador: universo.length,
      conceptosCruzados,
      conceptosSinColumnaEnTabulado: conceptosSinColumnaEnTabulado.length,
      columnasSinCodigo: columnasSinCodigo.length,
      celdasSinCodigo: celdasSinCodigoTotal,
      difImporteTotal: stats.diffTotalAmount,
      difCantidadTotal: difiere.reduce((a, f) => a + Math.abs(f.difCantidad ?? 0), 0),
      cantidadesEnTabulado,
      totalizadorCargado,
      periodosCoinciden: periodosCoinciden(mapping.period || '', periodoTabulado, periodoTotalizador),
      worstCase: stats.worstCase,
    },
  };
}

/**
 * Los archivos tienen que ser del mismo mes: cruzar el Tabulado de julio
 * contra el importador de agosto da un resultado entero coherente y entero
 * equivocado. El importador no declara período (D-070), así que se comparan el
 * del selector con los que sí lo declaran: nunca son los tres.
 */
function periodosCoinciden(periodApp, periodoTabulado, periodoTotalizador) {
  const declarados = [periodoTabulado, periodoTotalizador].filter(Boolean);
  if (!declarados.length) return null;          // ningún archivo lo declara: no se puede chequear
  if (declarados.some(p => p !== declarados[0])) return false;
  if (!periodApp) return null;
  return declarados[0] === periodApp;
}

/** Qué archivos son de otro mes, uno por renglón. Vacío si coinciden o si ninguno dice de qué mes es. */
function avisosDeOtroMes(results) {
  if (results.summary.periodosCoinciden !== false) return [];
  const archivos = [['Tabulado de Axton', results.periodoTabulado], ['Totales de Concepto', results.periodoTotalizador]];
  const avisos = archivos.map(([fileLabel, declarado]) => {
    const otro = periodMismatch(declarado, results.period);
    return otro && periodMismatchText({ fileLabel, ...otro, period: results.period });
  }).filter(Boolean);
  return avisos.length ? avisos
    : [`El Tabulado de Axton es de ${periodToLabel(results.periodoTabulado)} y el Totales de Concepto, de ${periodToLabel(results.periodoTotalizador)}.`];
}

/** El renglón de «Chequeos» sobre el mes: dice qué archivos se miraron, porque el importador no declara el suyo. */
export function chequeoDelMes(results) {
  const ok = results.summary.periodosCoinciden;
  const elegido = results.period ? periodToLabel(results.period) : 'el mes que estás controlando';
  if (ok === null || ok === undefined) {
    return { ok: false, label: 'No se pudo chequear de qué mes son los archivos',
      detail: `ninguno lo dice: fijate vos que los tres sean de ${elegido}` };
  }
  if (ok === false) {
    return { ok: false, label: 'Hay un archivo de otro mes', detail: avisosDeOtroMes(results).join(' ') };
  }
  const miran = [results.periodoTabulado && 'El Tabulado', results.periodoTotalizador && 'el Totales de Concepto'].filter(Boolean);
  const callan = ['el importador', !results.periodoTabulado && 'el Tabulado',
    results.totalizadorCargado && !results.periodoTotalizador && 'el Totales de Concepto'].filter(Boolean);
  const sujeto = enumerar(miran);
  return { ok: true,
    label: `${sujeto.charAt(0).toUpperCase()}${sujeto.slice(1)} ${miran.length === 1 ? 'es' : 'son'} de ${elegido}`,
    detail: `${enumerar(callan)} no ${callan.length === 1 ? 'dice' : 'dicen'} de qué mes ${callan.length === 1 ? 'es' : 'son'}: fijate vos` };
}

// ── Resumen para la tarjeta colapsada y el semáforo ──────────────────────────

/**
 * Cuánto se controló de verdad. "No se liquidó" es una respuesta —se buscó y no está—, así que cuenta como
 * controlado; que el legajo entero falte en la liquidación, no. Se calcula sobre lo que ya guarda la corrida, para
 * que una vieja salga con el mismo color.
 *
 * Lo que el analista declaró en el Paso 2 como "otra unidad" no cuenta como pendiente: es una decisión suya, no un
 * hueco del archivo. Sigue listado, y el legajo del que no se comparó nada más sigue para revisar (D-073).
 */
function cobertura(results) {
  const filas = results.filas || [];
  const controladas = filas.filter(f => f.banda === 'coincide' || f.banda === 'difiere'
    || f.motivo === 'no_liquidado' || f.motivo === 'tabulado_sin_columna_no_liquidado').length;
  const n = (cant, uno, varios) => (cant > 0 ? `${cant} ${cant === 1 ? uno : varios}` : null);
  const pendiente = enumerar([
    n((results.noParseables || []).length, 'valor ilegible del importador', 'valores ilegibles del importador'),
    n((results.filasSinLegajoImportador || []).length, 'fila sin legajo', 'filas sin legajo'),
    n((results.columnasSinCodigo || []).length, 'columna sin código', 'columnas sin código'),
    n(filas.filter(f => f.motivo === 'liquidacion_ilegible' || f.sinLeer).length,
      'valor ilegible de la liquidación', 'valores ilegibles de la liquidación'),
    n(filas.filter(f => f.banda === 'no_comparable' && !['unidad_distinta_declarada', 'liquidacion_ilegible'].includes(f.motivo)).length,
      'novedad sin una medida en común', 'novedades sin una medida en común'),
  ]);
  // Con un archivo de otro mes se comparó, pero contra lo que no era: no puede salir en verde.
  const otroMes = avisosDeOtroMes(results);
  // Si no hay ninguno en común con ninguno de los dos, ya lo dice `sinControlar`.
  const [ajeno] = results.summary.legajosEnComun > 0 ? results.summary.archivosSinLegajosEnComun || [] : [];
  const otraEmpresa = ajeno
    ? `Ningún legajo del importador está en ${ajeno}: revisá si ese archivo es de la misma empresa o la columna de legajo.` : null;
  const flags = coverageFlags({ compared: controladas, uncompared: pendiente || otroMes.length || otraEmpresa ? 1 : 0 });
  const sinControlar = !flags.sinControlar ? null
    : results.summary.legajosEnComun === 0
      ? 'Ningún legajo del importador está en la liquidación: revisá si los archivos son de la misma empresa o la columna de legajo.'
      : `No se pudo comparar ninguna novedad contra la liquidación${pendiente ? `: ${pendiente}` : ''}.`;
  return { flags, pendiente, sinControlar, otroMes, otraEmpresa };
}

export function summarizeNovedadesLiquidacion(results) {
  if (results?.error) {
    // 'error' y no 'warning', para que el texto del error salga en las cuatro
    // pantallas; con 'warning' y sin totales la tarjeta queda neutra.
    return {
      // No se comparó nada: "Sin controlar", no rojo, que es "hay diferencias" (D-118).
      status: 'error', sinControlar: true, headline: results.error, insights: [],
      unit: null, unitsTotal: null, unitsWithDiff: null,
      diffTotalAmount: null, worstCase: null, contextNote: null,
    };
  }

  const s = results.summary;
  const insights = [];
  if (s.difiere > 0) insights.push({ type: 'warning', label: 'novedades con diferencia', value: s.difiere });
  if (s.sinContraparte > 0) insights.push({ type: 'warning', label: 'novedades sin contraparte', value: s.sinContraparte });
  if (s.noComparable > 0) insights.push({ type: 'info', label: 'novedades no comparables', value: s.noComparable });
  if (s.columnasSinCodigo > 0) insights.push({ type: 'warning', label: 'columnas sin código de concepto', value: s.columnasSinCodigo });
  if (s.conceptosSinColumnaEnTabulado > 0) insights.push({ type: 'info', label: 'conceptos sin columna en el Tabulado', value: s.conceptosSinColumnaEnTabulado });
  const ilegibles = (results.noParseables || []).length;
  if (ilegibles > 0) insights.push({ type: 'warning', label: 'valores del importador que no se pudieron leer', value: ilegibles });
  const sinLegajo = (results.filasSinLegajoImportador || []).length;
  if (sinLegajo > 0) insights.push({ type: 'warning', label: 'filas del importador con datos y sin legajo', value: sinLegajo });
  if (s.parciales > 0) insights.push({ type: 'info', label: 'comparadas por una sola medida', value: s.parciales });

  // La unidad es el legajo (nunca la fila del cruce, que es legajo × concepto e
  // inflaría el denominador diez veces). Al numerador entran los legajos con
  // diferencia o sin contraparte, MÁS los legajos de los que no se pudo
  // comparar nada: no tener con qué comparar no es aprobar (D-070).
  const unitsTotal = s.legajos;
  const unitsWithDiff = s.legajosParaRevisar;

  const { flags, pendiente, sinControlar, otroMes, otraEmpresa } = cobertura(results);
  if (otroMes.length > 0) {
    insights.unshift({ type: 'warning', label: otroMes.length === 1 ? 'archivo de otro mes' : 'archivos de otro mes', value: otroMes.length });
  }

  if (otraEmpresa) insights.unshift({ type: 'warning', label: 'archivo sin ningún legajo en común', value: 1 });

  const limpio = unitsWithDiff === 0 && !pendiente && !sinControlar && !otraEmpresa && s.periodosCoinciden !== false;

  return {
    status: limpio ? 'success' : 'warning',
    ...flags,
    warnText: !flags.semaforoFloor ? null : otroMes.length ? 'hay un archivo de otro mes'
      : otraEmpresa ? 'un archivo parece de otra empresa' : 'quedó algo sin comparar',
    headline: sinControlar
      || `${s.legajos} legajo${s.legajos === 1 ? '' : 's'} · ${s.pares} novedad${s.pares === 1 ? '' : 'es'} cruzada${s.pares === 1 ? '' : 's'} `
        + `· ${s.difiere} con diferencia${s.sinContraparte > 0 ? ` · ${s.sinContraparte} sin contraparte` : ''}`
        + (pendiente ? ` · quedó sin comparar: ${pendiente}.` : '')
        + (otroMes.length ? ` · ${otroMes.join(' ')}` : '')
        + (otraEmpresa ? ` · ${otraEmpresa}` : ''),
    insights,
    unit: 'legajo',
    unitsTotal,
    unitsWithDiff,
    diffTotalAmount: s.difImporteTotal,
    worstCase: s.worstCase,
    contextNote: `se comparó ${s.paresComparados} de ${s.pares} novedades`
      + (s.noComparable > 0 ? `: ${s.noComparable} no comparables` : '')
      + (s.sinContraparte > 0 ? `${s.noComparable > 0 ? ' y' : ':'} ${s.sinContraparte} sin contraparte` : ''),
    resumen: resumenDelControl(results),
  };
}

// ── El sub-objeto que dibuja el tablero del Resumen ─────────────────────────
//
// Los conteos y las claves van en LEGAJO (la unidad del control, D-070), nunca
// en la fila legajo × concepto del cruce: se arma una fila por legajo,
// agregando sus pares.

/**
 * Junta los pares de un legajo en una sola fila. `difImporte` es la suma CON
 * SIGNO de los pares en banda "difiere" (`null`, no `0`, si el legajo no tiene
 * ninguno — su problema es "sin contraparte" o "no comparable", no un importe).
 * `peor` es el concepto que más aporta a esa suma en valor absoluto: la misma
 * prioridad que usa el resto del repo para elegir UNA causa por unidad.
 */
function filasLegajoParaResumen(results) {
  const porLegajo = new Map();
  const get = (clave) => {
    let r = porLegajo.get(clave);
    if (!r) {
      r = { clave, legajo: clave, nombre: '', difImporte: null, peor: null };
      porLegajo.set(clave, r);
    }
    return r;
  };

  for (const f of results.filas) {
    const r = get(f.clave);
    r.legajo = f.legajo;
    r.nombre = f.nombre;
    if (f.banda === 'difiere' && f.difImporte !== null) {
      r.difImporte = (r.difImporte ?? 0) + f.difImporte;
      if (!r.peor || Math.abs(f.difImporte) > Math.abs(r.peor.difImporte)) {
        r.peor = { claveConcepto: f.claveConcepto, codigo: f.codigo, rotulo: f.rotulo || f.codigo, difImporte: f.difImporte };
      }
    }
  }
  // El legajo del que no se pudo comparar nada (D-073) igual entra, sin causa:
  // el problema no es un concepto puntual, es que no hubo con qué comparar.
  for (const clave of results.legajosSinNadaComparado) get(clave);

  return [...porLegajo.values()];
}

/**
 * El puente: no hay un total en pesos único de "Pedido" y "Liquidado" que
 * cierre limpio (un legajo puede pedir en un concepto y liquidar en otro, o
 * pedir cantidad y liquidar importe) — por eso el puente cuenta PARES legajo ×
 * concepto (`kind: 'counts'`), no plata, con las 4 bandas del cruce como la
 * franja de proporción del medio (D-073).
 */
function bridgeDelRun(results) {
  const s = results.summary;
  if (s.pares === 0) return null;

  const pedido = results.filas.filter(f => f.novCantidad !== null || f.novImporte !== null).length;
  const liquidado = results.filas.filter(f => f.liqCantidad !== null || f.liqImporte !== null).length;
  const pctCoincide = Math.round((s.coincide / s.pares) * 100);

  return {
    kind: 'counts',
    steps: [
      { label: 'Pedido',              amount: pedido,     tone: 'ink',
        note: 'pares legajo × concepto con novedad cargada' },
      { label: 'Diferencia comparada', amount: s.difiere, tone: 'error',
        note: 'de los pares que se pudieron comparar' },
      { label: 'Liquidado',           amount: liquidado,  tone: 'ink',
        note: 'pares con algo liquidado' },
    ],
    proportion: {
      parts: [
        { tone: 'accent',  amount: s.coincide,        label: 'Coincide' },
        { tone: 'error',   amount: s.difiere,         label: 'Con diferencia' },
        { tone: 'neutral', amount: s.noComparable,    label: 'No comparable' },
        { tone: 'warn',    amount: s.sinContraparte,  label: 'Sin contraparte' },
      ],
      note: `El ${pctCoincide} % de los ${s.pares} pares legajo × concepto coincide.`,
    },
  };
}

/**
 * Si esta fila es de las que hacen que SU legajo cuente para revisar (la misma
 * regla de `legajosConDif` en `runNovedadesLiquidacion()`, reconstruida sobre
 * `banda`/`lado`/`motivo` porque el `run()` no expone el Set): "difiere"
 * siempre, y "sin contraparte" salvo la excepción de D-070 (todo lo que el
 * analista declaró que no llega a la liquidación).
 */
function filaEsParaRevisar(f) {
  if (f.banda === 'difiere') return true;
  if (f.banda === 'sin_contraparte') return !(f.lado === 'solo_novedad' && f.motivo === 'sin_liquidacion_esperada');
  return false;
}

function resumenDelControl(results) {
  const filas = filasLegajoParaResumen(results);
  // El mismo universo que cuenta `unitsWithDiff` (D-073): con diferencia real,
  // MÁS el legajo del que no se pudo comparar nada — ese tampoco es "aprobado".
  const legajosParaRevisar = new Set([
    ...results.filas.filter(filaEsParaRevisar).map(f => f.clave),
    ...results.legajosSinNadaComparado,
  ]);
  const conDif = filas.filter(f => legajosParaRevisar.has(f.clave));

  return resumenStats({
    unit: 'legajo',
    rows: conDif,
    allRows: filas,
    diff: (f) => f.difImporte,
    key: (f) => f.clave,
    unitLabel: (f) => f.nombre,
    // Con un solo importador hay una sola unidad y el corte sale en una barra al 100 %: cierto y no estorba.
    group: { uo: (f) => unidadDelLegajo(results, f.clave) },
    cause: (f) => (f.peor ? { key: f.peor.claveConcepto, label: f.peor.rotulo, code: f.peor.codigo } : null),
    top: (f) => ({ legajo: f.legajo, nombre: f.nombre, rubro: f.peor?.rotulo ?? null }),
    bridge: bridgeDelRun(results),
    // `difImporte = novImporte − liqImporte`: positivo es "se pidió más de lo
    // que se liquidó" (liquidado de menos), negativo es lo contrario. "De
    // más/De menos" genérico leería esto al revés de lo que pasó.
    sideLabels: {
      over:  { label: 'Liquidado de menos', note: 'lo pedido no llegó completo a la liquidación' },
      under: { label: 'Liquidado de más',   note: 'se liquidó más de lo que se pidió' },
    },
  });
}

// ── Pantalla ─────────────────────────────────────────────────────────────────

export function renderNovedadesLiquidacionResults(results, container) {
  container.innerHTML = '';

  if (results?.error) {
    container.innerHTML = `<p class="text-muted" style="padding:var(--sp-4);">${esc(results.error)}</p>`;
    return;
  }

  renderResumenDetalle(container, {
    controlId: 'novedades_liquidacion',
    // Con diferencias lo primero que se ve es POR QUÉ falla (§2): abre en Fichas.
    conDiferencias: (results.summary?.difiere ?? 0) > 0,
    resumen: (panel) => renderResumen(results, panel),
    fichas: (panel) => renderNovLiqFichas(results, panel),
    planilla: (panel) => renderDetalle(results, panel),
  });
}

function renderResumen(results, panel) {
  const s = results.summary;

  const { pendiente, sinControlar, otroMes, otraEmpresa } = cobertura(results);
  const tone = (sinControlar || pendiente || otraEmpresa || s.difiere > 0 || s.sinContraparte > 0 || s.periodosCoinciden === false)
    ? 'warn'
    : (s.legajosSinNadaComparado > 0 ? 'warn' : 'ok');

  if (otroMes.length) {
    renderVerdict(panel, { tone: 'error', title: 'Hay un archivo de otro mes', body: esc(otroMes.join(' ')) });
  }
  if (otraEmpresa) {
    renderVerdict(panel, { tone: 'error', title: 'Un archivo parece de otra empresa', body: esc(otraEmpresa) });
  }

  renderVerdict(panel, {
    tone,
    title: sinControlar || ((s.difiere === 0 && s.sinContraparte === 0
      ? (s.paresComparados === 1 ? 'La única novedad comparada coincide con la liquidación'
        : `Las ${s.paresComparados} novedades comparadas coinciden con la liquidación`)
      : `${s.difiere} novedad${s.difiere === 1 ? '' : 'es'} con diferencia y ${s.sinContraparte} sin contraparte`)
      + (pendiente ? `; quedó sin comparar: ${pendiente}` : '')),
    body: `De las ${s.pares} novedades del importador que entraron al cruce se comparó ${s.paresComparados}. `
      + (s.noComparable > 0
        ? `${s.noComparable} no se pudieron comparar y salen listadas con el motivo. `
        : '')
      + (s.legajosSinNadaComparado > 0
        ? `De ${s.legajosSinNadaComparado} legajo${s.legajosSinNadaComparado === 1 ? '' : 's'} no se pudo comparar nada, así que quedan para revisar. `
        : '')
      + (!results.totalizadorCargado
        ? 'Sin el reporte de Totales de Concepto, "sin contraparte" no distingue entre no liquidado y no mostrado por el Tabulado.'
        : ''),
  });

  renderTiles(panel, [
    { label: 'Legajos cruzados', value: String(s.legajos),
      sub: `${s.conceptosCruzados} conceptos · ${s.legajosParaRevisar} para revisar` },
    { label: 'Coinciden', value: String(s.coincide), sub: s.parciales > 0 ? `${s.parciales} por una sola medida` : 'cantidad e importe' },
    { label: 'Con diferencia', value: String(s.difiere), tone: s.difiere > 0 ? 'error' : undefined,
      sub: s.difImporteTotal ? `$ ${fmtNum(s.difImporteTotal)} en total` : 'sin diferencia de importe' },
    { label: 'No comparables', value: String(s.noComparable), tone: s.noComparable > 0 ? 'warn' : undefined,
      sub: results.cantidadesEnTabulado ? 'por unidad o por medida ausente' : 'el Tabulado vino sólo con importes' },
    { label: 'Sin contraparte', value: String(s.sinContraparte), tone: s.sinContraparte > 0 ? 'warn' : undefined,
      sub: `${s.soloEnImportador} pedida${s.soloEnImportador === 1 ? '' : 's'} y no liquidada${s.soloEnImportador === 1 ? '' : 's'}`
        + ` · ${s.soloEnLiquidacion} liquidada${s.soloEnLiquidacion === 1 ? '' : 's'} sin novedad` },
  ]);

  // Las columnas sin código van SIEMPRE en su propia sección: son novedades
  // enteras que no entraron al cruce (D-070).
  if (results.columnasSinCodigo.length) {
    renderIssues(panel, {
      heading: 'Columnas del importador sin código de concepto',
      items: results.columnasSinCodigo.map(c => ({
        sev: 'hi',
        who: c.rotulo ? c.rotulo : `Columna ${c.letra}`,
        sub: `columna ${c.letra}${deArchivo(c)}`,
        what: `${c.celdas} celda${c.celdas === 1 ? '' : 's'} con datos que no entraron al cruce`,
        why: 'sin código de concepto no hay contra qué cruzarla. Ponele el código en el Excel y volvé a subirlo.',
      })),
    });
  }

  const ilegibles = results.noParseables || [];
  const sinLegajo = results.filasSinLegajoImportador || [];
  if (ilegibles.length || sinLegajo.length) {
    renderIssues(panel, {
      heading: 'Novedades del importador que no se pudieron leer',
      items: [
        ...ilegibles.map(v => ({
          sev: 'hi',
          who: v.legajo ? `Legajo ${v.legajo}` : `Fila ${v.fila}`,
          what: `concepto ${v.codigo || '—'} (columna ${v.letraCol}, fila ${v.fila}${deArchivo(v)}): ${v.motivo}`,
          why: 'no entró al cruce. Corregí la celda en el importador y volvé a ejecutar.',
        })),
        ...(sinLegajo.length ? [{
          sev: 'hi',
          who: 'Filas sin legajo',
          what: `${sinLegajo.length} fila${sinLegajo.length === 1 ? '' : 's'} con datos y sin legajo (fila ${sinLegajo.slice(0, 10).map(x => `${x?.fila ?? x}${deArchivo(x)}`).join(', ')}`
            + `${sinLegajo.length > 10 ? ', …' : ''})`,
          why: 'si es una nota, borrala del archivo; si es un empleado, le falta el legajo y no se controló.',
        }] : []),
      ],
    });
  }

  if (s.difiere > 0) {
    renderIssues(panel, {
      heading: 'Novedades que no coinciden con la liquidación',
      // El concepto va en `what` y no en `sub`: cuando un legajo tiene dos
      // novedades, renderIssues las agrupa por `who` y descarta el `sub` — y en
      // un control cuya unidad es legajo + concepto, quedarse sin el concepto
      // deja dos renglones de importes sin decir de qué son.
      items: results.filas.filter(f => f.banda === 'difiere').slice(0, 50).map(f => ({
        who: `Legajo ${f.legajo}${f.nombre ? ` — ${f.nombre}` : ''}`,
        what: `concepto ${f.codigo}${f.rotulo ? ` — ${f.rotulo}` : ''} · `
          + `novedad: cantidad ${fmtNum(f.novCantidad)} / importe ${fmtNum(f.novImporte)} · `
          + `liquidado: cantidad ${fmtNum(f.liqCantidad)} / importe ${fmtNum(f.liqImporte)}`,
        why: origenDetalle(f) + (f.comparado ? ` · ${COMPARADO_LABEL[f.comparado]}` : ''),
      })),
    });
  }

  const sinContraparte = results.filas.filter(f => f.banda === 'sin_contraparte');
  if (sinContraparte.length) {
    renderIssues(panel, {
      heading: 'Novedades sin contraparte',
      items: sinContraparte.slice(0, 50).map(f => ({
        sev: f.motivo === 'sin_liquidacion_esperada' ? 'minor' : (f.lado === 'solo_novedad' ? 'hi' : undefined),
        who: `Legajo ${f.legajo}${f.nombre ? ` — ${f.nombre}` : ''}`,
        what: `concepto ${f.codigo}${f.rotulo ? ` — ${f.rotulo}` : ''} · `
          + (f.lado === 'solo_novedad'
            ? `se pidió liquidar (cantidad ${fmtNum(f.novCantidad)} / importe ${fmtNum(f.novImporte)}) y no aparece en la liquidación`
            : `está liquidado (cantidad ${fmtNum(f.liqCantidad)} / importe ${fmtNum(f.liqImporte)}) y no hay novedad cargada`),
        why: MOTIVO_LABEL[f.motivo] || '',
      })),
    });
  }

  const noComparables = results.filas.filter(f => f.banda === 'no_comparable');
  if (noComparables.length) {
    renderIssues(panel, {
      heading: 'Novedades que no se pudieron comparar',
      items: agruparPorMotivo(noComparables).map(g => ({
        who: MOTIVO_LABEL[g.motivo] || g.motivo,
        what: `${g.filas.length} novedad${g.filas.length === 1 ? '' : 'es'} en ${g.legajos} legajo${g.legajos === 1 ? '' : 's'} `
          + `(conceptos ${g.conceptos.slice(0, 6).join(', ')}${g.conceptos.length > 6 ? ' …' : ''})`,
        why: 'no bloquea el control y tampoco lo aprueba: no se convierte nada de horas a días ni al revés.',
      })),
    });
  }

  if (results.conceptosSinColumnaEnTabulado.length) {
    renderIssues(panel, {
      heading: 'Conceptos del importador sin columna en el Tabulado',
      items: results.conceptosSinColumnaEnTabulado.map(c => ({
        sev: c.liquidadoEnTotalizador === null ? 'hi' : 'minor',
        who: `Concepto ${c.codigo}${c.rotulo ? ` — ${c.rotulo}` : ''}`,
        what: c.liquidadoEnTotalizador === true
          ? 'el Tabulado no lo muestra, pero el reporte de Totales de Concepto sí lo trae: se comparó contra el totalizador'
          : c.liquidadoEnTotalizador === false
            ? 'no está en el Tabulado ni en el reporte de Totales de Concepto: no se liquidó este mes'
            : 'el Tabulado no trae columna para este concepto y no se cargó el reporte de Totales de Concepto',
        why: c.liquidadoEnTotalizador === null
          ? 'cargá el reporte de Totales de Concepto para saber si se liquidó'
          : 'hay conceptos que se liquidan y el Tabulado no muestra en columna propia',
      })),
    });
  }

  renderChecks(panel, {
    heading: 'Chequeos del cruce',
    items: [
      chequeoDelMes(results),
      {
        label: 'Todas las columnas del importador tienen código de concepto',
        ok: s.columnasSinCodigo === 0,
        detail: s.columnasSinCodigo === 0
          ? 'todas las columnas con datos entraron al cruce'
          : `${s.columnasSinCodigo} columnas con ${s.celdasSinCodigo} celdas quedaron afuera`,
      },
      {
        label: 'El Tabulado trae cantidades para comparar',
        ok: results.cantidadesEnTabulado,
        detail: results.cantidadesEnTabulado
          ? 'el export trae los pares Cant/Imp por concepto'
          : 'el export vino sólo con importes: las cantidades no se comparan y no se deducen del importe',
      },
      {
        label: 'Se cargó el reporte de Totales de Concepto',
        ok: results.totalizadorCargado,
        detail: results.totalizadorCargado
          ? 'permite distinguir "no se liquidó" de "el Tabulado no lo muestra"'
          : 'sin él, las novedades sin contraparte salen sin motivo cierto',
      },
      {
        label: 'De cada legajo se pudo comparar al menos una novedad',
        ok: s.legajosSinNadaComparado === 0,
        detail: s.legajosSinNadaComparado === 0
          ? `los ${s.legajos} legajos del cruce tienen al menos una novedad comparada`
          : `de ${s.legajosSinNadaComparado} legajos no se pudo comparar nada: quedan para revisar`,
      },
      ...(results.totalesQueNoCierran.length ? [{
        label: 'Los totales del Tabulado cierran contra su TOTAL GENERAL',
        ok: false,
        detail: `${results.totalesQueNoCierran.length} columnas no cierran: el export puede venir retocado a mano`,
      }] : []),
    ],
  });

  if (results.avisos.length) {
    renderIssues(panel, {
      heading: 'Avisos de la lectura de los archivos',
      items: results.avisos.map(a => ({ sev: 'minor', who: 'Aviso', what: a })),
    });
  }
}

function agruparPorMotivo(filas) {
  const porMotivo = new Map();
  for (const f of filas) {
    if (!porMotivo.has(f.motivo)) porMotivo.set(f.motivo, []);
    porMotivo.get(f.motivo).push(f);
  }
  return [...porMotivo].map(([motivo, fs]) => ({
    motivo,
    filas: fs,
    legajos: new Set(fs.map(f => f.clave)).size,
    conceptos: [...new Set(fs.map(f => f.codigo))],
  }));
}

// De qué archivo salió el número liquidado, en dos formas: la suelta para la
// celda de la tabla y la contraída para meterla en una frase. Con una sola forma
// la frase queda "sale de el Tabulado" en todas las filas de la banda que el
// analista abre primero.
const ORIGEN_SUELTO = {
  tabulado:    'el Tabulado',
  totalizador: 'el reporte de Totales de Concepto',
  ambos:       'el Tabulado y el reporte de Totales de Concepto',
  ninguno:     'la liquidación',
};
export const ORIGEN_EN_FRASE = {
  tabulado:    'del Tabulado',
  totalizador: 'del reporte de Totales de Concepto',
  ambos:       'del Tabulado y del reporte de Totales de Concepto',
  ninguno:     'de la liquidación',
};

function origenClave(f) {
  const origenes = new Set([f.liqCantidadOrigen, f.liqImporteOrigen].filter(Boolean));
  if (origenes.size === 0) return 'ninguno';
  if (origenes.size === 2) return 'ambos';
  return origenes.has('tabulado') ? 'tabulado' : 'totalizador';
}

function origenTexto(f) {
  return ORIGEN_SUELTO[origenClave(f)];
}

/**
 * De dónde salió el número liquidado y cuántas filas se sumaron para formarlo.
 * Las liquidaciones del Tabulado se nombran sólo si el número salió de ahí: con
 * el importe del totalizador, hablar de "las 3 liquidaciones del mes" manda al
 * analista a buscarlo al archivo equivocado.
 */
function origenDetalle(f) {
  const delTabulado = f.liqCantidadOrigen === 'tabulado' || f.liqImporteOrigen === 'tabulado';
  const delTotalizador = f.liqCantidadOrigen === 'totalizador' || f.liqImporteOrigen === 'totalizador';
  let texto = `el dato liquidado sale ${ORIGEN_EN_FRASE[origenClave(f)]}`;
  if (delTabulado && f.tabLiquidaciones > 1) {
    texto += `, sumando las ${f.tabLiquidaciones} liquidaciones del mes de este legajo`;
  }
  if (delTotalizador && f.totFilas > 1) {
    texto += `, sumando las ${f.totFilas} filas del reporte de Totales de Concepto`;
  }
  return texto;
}

// ── Solapa Planilla ───────────────────────────────────────────────────────────
//
// El cruce entero en UNA tabla, con las columnas en bandas: lo pedido · lo
// liquidado · la diferencia · de dónde salió el número. Antes eran cuatro tablas
// con columnas distintas —una por banda del cruce— y había que cambiar de vista
// para saber si un legajo tenía además una novedad sin contraparte.
//
// Las cuatro bandas del cruce no desaparecen: pasan a ser el estado de cada fila
// —los cinco chips de la barra— y lo que el estado no distingue (de qué lado
// falta la novedad, por qué no se pudo comparar) queda en "Marcas ▾".
//   difiere         → Con diferencia
//   coincide        → Al centavo, o Dentro del margen si quedó abajo del monto
//   no_comparable   → Sin comparar
//   sin_contraparte → Sin comparar

/**
 * En qué estado cerró cada novedad. `banda` ya trae la decisión del control —se
 * calculó con `isDiff()`, o sea con el monto de diferencia del cliente (D-069)—
 * así que acá sólo se traduce; lo único que se agrega es partir "coincide" entre
 * el centavo y el margen, que es lo que los cinco chips distinguen.
 */
export function estadoDeNovedad(f) {
  if (f.banda === 'difiere') return 'conDif';
  if (f.banda !== 'coincide' || f.sinLeer) return 'sinComparar';
  const dImp  = Math.abs(f.difImporte ?? 0);
  const dCant = Math.abs(f.difCantidad ?? 0);
  return (dImp <= CANTIDAD_EPS && dCant <= CANTIDAD_EPS) ? 'centavo' : 'margen';
}

const NO_APLICA_NOV_LIQ = {};

function renderDetalle(results, panel) {
  const filas = results.filas || [];
  const maxDifImp  = filas.reduce((m, f) => Math.max(m, Math.abs(f.difImporte ?? 0)), 0);
  const maxDifCant = filas.reduce((m, f) => Math.max(m, Math.abs(f.difCantidad ?? 0)), 0);

  const columns = [
    { key: 'legajo', label: 'Legajo', band: 'Identificación' },
    { key: 'nombre', label: 'Nombre', band: 'Identificación' },
    { key: 'codigo', label: 'Concepto', sub: 'código del importador', band: 'Identificación',
      cell: f => `${esc(f.codigo)}${f.rotulo ? ` <span class="text-muted">${esc(f.rotulo)}</span>` : ''}` },

    { key: 'novCantidad', label: 'Cantidad', sub: 'lo pedido', num: true, band: 'Novedad' },
    { key: 'novImporte',  label: 'Importe',  sub: 'lo pedido', num: true, band: 'Novedad', close: true },

    { key: 'liqCantidad', label: 'Cantidad', sub: 'todas las liquidaciones del mes', num: true, band: 'Liquidación' },
    { key: 'liqImporte',  label: 'Importe',  sub: 'todas las liquidaciones del mes', num: true, band: 'Liquidación', close: true },

    // La cantidad se mide con su propio EPS y no con el monto del cliente: el
    // monto está en pesos, y con $ 100 tres horas de más desaparecerían detrás
    // del umbral. Es la misma regla con la que el control decidió la banda.
    { key: 'difCantidad', label: 'Δ cantidad', sub: 'novedad − liquidación', num: true, band: 'Diferencia',
      mag: true,
      cell: f => diffBadgeHtml(f.difCantidad, { max: maxDifCant, eps: CANTIDAD_EPS, absentLabel: 'no se comparó' }) },
    { key: 'difImporte',  label: 'Δ importe',  sub: 'novedad − liquidación', num: true, band: 'Diferencia',
      close: true, mag: true,
      cell: f => diffBadgeHtml(f.difImporte, { max: maxDifImp, absentLabel: 'no se comparó' }) },

    { key: 'porQue', label: 'De dónde sale', sub: 'el número liquidado, o por qué no se comparó',
      band: 'Contexto', total: false, cell: f => esc(porQueTexto(f)) },
  ];

  const plano = () => buildCrucePlano(results);

  renderPlanillaPanel(panel, {
    rows: filas,
    columns,
    // La fila de TOTAL cuenta NOVEDADES, que es lo que hay una por fila. La
    // unidad del semáforo sigue siendo el legajo y no se toca (`unitsTotal`).
    unitLabel: 'novedades',
    estadoDe: estadoDeNovedad,
    noAplica: NO_APLICA_NOV_LIQ,
    marcas: [
      { value: 'solo_novedad',     label: 'Sólo en el importador',        match: f => f.lado === 'solo_novedad' },
      { value: 'solo_liquidacion', label: 'Sólo en la liquidación',       match: f => f.lado === 'solo_liquidacion' },
      { value: 'no_comparable',    label: 'No se pudo comparar',          match: f => f.banda === 'no_comparable' },
      { value: 'parcial',          label: 'Comparada por una sola medida', match: f => !!f.parcial },
    ],
    getLabel: f => `${f.legajo} — ${f.codigo}`,
    searchLabel: 'Buscar legajo o concepto',
    searchPlaceholder: 'Legajo o código de concepto…',
    stickyCols: 2,
    onExport: (exportEl) => renderExportMenu(exportEl, {
      onExcel: () => descargarCruce(results),
      onCsv: () => { const p = plano(); downloadCsv(p.headers, p.rows, nombreArchivo(results, 'csv')); },
      onCopy: () => { const p = plano(); copyRowsToClipboard(p.headers, p.rows); },
    }),
    emptyText: 'Ninguna novedad quedó con los filtros puestos.',
    footnote: (shown) => `Mostrando ${shown.length} de ${filas.length} novedad${filas.length === 1 ? '' : 'es'} cruzadas. `
      + '«—» no es un cero: es que no hay dato de esa medida en ese lado. La diferencia es novedad '
      + 'menos liquidación, y del Tabulado se suman todas las liquidaciones del mes de cada legajo.' + notaDelTotal(shown),
  });
}

/** El TOTAL de cada Δ suma lo comparado: si no da la resta de los dos totales de al lado, se dice (C-2). */
export function notaDelTotal(filas) {
  const suma = key => filas.reduce((s, f) => s + (f[key] ?? 0), 0);
  const cierra = (nov, liq, dif) => Math.abs(suma(nov) - suma(liq) - suma(dif)) <= CENTAVO;
  return cierra('novCantidad', 'liqCantidad', 'difCantidad') && cierra('novImporte', 'liqImporte', 'difImporte')
    ? '' : ' El total de Δ suma sólo lo comparado.';
}

/** De dónde salió el número liquidado, o por qué esa fila no se pudo comparar. */
function porQueTexto(f) {
  if (f.banda === 'no_comparable' || f.banda === 'sin_contraparte') {
    return MOTIVO_CORTO[f.motivo] || f.motivo || '';
  }
  if (f.comparado === 'cero') return COMPARADO_LABEL.cero;
  return origenTexto(f) + (f.comparado ? ` · ${COMPARADO_LABEL[f.comparado]}` : '') + (f.sinLeer ? ' · la otra medida no se puede leer' : f.parcial ? ' · una sola medida' : '');
}

// ── Solapa Fichas (§4 de specs/vista-estandar-resultados.md) ─────────────────
//
// La unidad del cruce es legajo × concepto, así que la tabla del Detalle tiene
// una fila por par y un legajo con seis novedades aparece seis veces, repartido
// además entre cuatro tablas —una por banda—. La ficha invierte eso: un legajo
// por tarjeta, con sus novedades adentro y las cuatro bandas juntas, que es la
// única forma de ver que la misma persona tiene una diferencia Y una novedad sin
// contraparte.
//
// La ficha no recalcula nada: `runNovedadesLiquidacion()` ya publica cada par
// con su banda, su motivo y sus dos diferencias. Acá se agrupan por legajo, se
// suman los dos lados y se escribe qué hacer.
//
// **Dos cosas que ya están decididas y la ficha no puede pisar (D-070/D-073):**
//   - El legajo del que no se pudo comparar NADA no queda aprobado. Nunca sale
//     en verde y la conclusión lo dice con esas palabras.
//   - "No comparable" se informa CON SU MOTIVO. El motivo va en la tabla de
//     detalle y, cuando es la causa principal del legajo, entero en la
//     conclusión: nunca escondido detrás de un guión.

/**
 * En qué estado cerró un legajo, para los cinco chips. Gana el peor de sus
 * novedades: `difiere` es "Con diferencia", `coincide` se parte entre el centavo
 * y el margen, y todo lo demás —no comparable, sin contraparte— es "Sin
 * comparar", que es ámbar y nunca se lee como aprobado.
 *
 * **Ojo con el conteo del semáforo**: el numerador de `summarize` deja afuera al
 * legajo cuyas novedades son TODAS conceptos que el analista marcó como que no
 * llegan a la liquidación (D-070). Ese legajo igual cae en "Sin comparar" acá,
 * porque en efecto no se comparó nada — no es una contradicción: el chip dice
 * cómo cerró el caso y el semáforo dice si hay que revisarlo. La ficha lo aclara
 * en su badge y en su conclusión.
 */
const ORDEN_ESTADO_NL = ['conDif', 'sinComparar', 'margen', 'centavo'];

function estadoDeNovedadFicha(f) {
  if (f.banda === 'difiere') return 'conDif';
  if (f.banda !== 'coincide' || f.sinLeer) return 'sinComparar';
  const dImp  = Math.abs(f.difImporte ?? 0);
  const dCant = Math.abs(f.difCantidad ?? 0);
  return (dImp <= CANTIDAD_EPS && dCant <= CANTIDAD_EPS) ? 'centavo' : 'margen';
}

function estadoDeFichaNovLiq(filas) {
  let peor = null;
  for (const f of filas) {
    const e = estadoDeNovedadFicha(f);
    if (peor === null || ORDEN_ESTADO_NL.indexOf(e) < ORDEN_ESTADO_NL.indexOf(peor)) peor = e;
  }
  return peor ?? 'sinComparar';
}

const SEVERIDAD_NL = { conDif: 'error', sinComparar: 'warn', margen: 'info', centavo: 'ok' };

/**
 * El segundo eje: qué MÁS le pasa al legajo, que no es cómo cerró. De acá salen
 * las pills de cada tarjeta y el desplegable `Marcas ▾` de la barra — la misma
 * lista y el mismo criterio, para que el filtro y la tarjeta nombren lo mismo.
 */
const MARCAS_NOV_LIQ = [
  { value: 'sinContraparte', label: 'Novedad sin contraparte', tone: 'info',
    match: f => f.filas.some(x => x.lado === 'solo_novedad' && x.motivo !== 'sin_liquidacion_esperada') },
  { value: 'sinNovedad', label: 'Liquidado sin novedad', tone: 'info',
    match: f => f.filas.some(x => x.lado === 'solo_liquidacion') },
  { value: 'noComparable', label: 'No se pudo comparar', tone: 'info',
    match: f => f.filas.some(x => x.banda === 'no_comparable') },
  { value: 'nadaComparado', label: 'Nada comparado', tone: 'info',
    match: f => f.nadaComparado },
  { value: 'parcial', label: 'Comparado por una sola medida', tone: 'neutral',
    match: f => f.filas.some(x => x.parcial) },
  { value: 'esperado', label: 'Esperado: no llega a la liquidación', tone: 'neutral',
    match: f => f.filas.some(x => x.motivo === 'sin_liquidacion_esperada') },
  { value: 'sinLiquidacion', label: 'Sin liquidación en el mes', tone: 'neutral',
    match: f => f.filas.some(x => x.motivo === 'legajo_sin_liquidacion') },
  { value: 'delTotalizador', label: 'Dato del totalizador', tone: 'neutral',
    match: f => f.filas.some(x => x.liqCantidadOrigen === 'totalizador' || x.liqImporteOrigen === 'totalizador') },
];

const NO_APLICA_FICHA_NL = {};

/** Los descriptores de ficha: uno por legajo del cruce. Exportada para el
 *  test: es donde se decide qué dice cada tarjeta. */
export function buildFichasNovLiq(results) {
  const sinNada = new Set(results.legajosSinNadaComparado || []);
  const porLegajo = new Map();
  for (const f of results.filas || []) {
    if (!porLegajo.has(f.clave)) porLegajo.set(f.clave, []);
    porLegajo.get(f.clave).push(f);
  }

  return [...porLegajo.entries()].map(([clave, filas]) => {
    const primera = filas[0];
    const difiere = filas.filter(f => f.banda === 'difiere');
    // "Comparado por importe" es el subconjunto donde los DOS lados trajeron
    // importe: es el único donde `pedido − liquidado` da exactamente la
    // diferencia, y por eso es el que arma la cascada.
    const conImporte = filas.filter(f => f.difImporte !== null);
    const conCantidad = filas.filter(f => f.difCantidad !== null);

    const base = {
      id: primera.legajo,
      clave,
      name: primera.nombre || `Legajo ${primera.legajo}`,
      filas,
      difiere,
      comparadas: filas.filter(f => f.banda === 'coincide' || f.banda === 'difiere'),
      nadaComparado: sinNada.has(clave),
      pedidoTotal:  sumaNullable(filas.map(f => f.novImporte)),
      pedidoComp:   sumaNullable(conImporte.map(f => f.novImporte)),
      liquidadoComp: sumaNullable(conImporte.map(f => f.liqImporte)),
      difImporte:   sumaNullable(conImporte.map(f => f.difImporte)),
      difCantidad:  sumaNullable(conCantidad.map(f => f.difCantidad)),
      conImporte,
      conCantidad,
    };
    // Lo que hay para revisar: la suma en valor absoluto de las diferencias de
    // importe que pasan el monto del cliente — el mismo número que totaliza el
    // Resumen (`difImporteTotal`), así que el KPI de la barra y el tile coinciden.
    base.aRevisar = difiere.reduce((s, f) =>
      s + (f.difImporte !== null && isDiff(f.difImporte) ? Math.abs(f.difImporte) : 0), 0);
    base.hayDifImporte = difiere.some(f => f.difImporte !== null && isDiff(f.difImporte));
    base.hayDifCantidad = difiere.some(f => f.difCantidad !== null && Math.abs(f.difCantidad) > CANTIDAD_EPS);
    base.estado = estadoDeFichaNovLiq(filas);
    return { ...base, ...presentacionNovLiq(base, results) };
  });
}

function presentacionNovLiq(f, results) {
  const sev = SEVERIDAD_NL[f.estado] || 'info';
  const cuenta = { coincide: 0, difiere: 0, no_comparable: 0, sin_contraparte: 0 };
  for (const x of f.filas) cuenta[x.banda] += 1;
  const liquidaciones = Math.max(0, ...f.filas.map(x => x.tabLiquidaciones || 0));

  return {
    unit: f.id,
    severity: sev,
    // La unidad organizativa la declara el archivo, no la fila: viene como
    // `{ numero, nombre }` y hay que armarla — pasarla tal cual dejaba un
    // "[object Object]" en la línea de identidad de todas las tarjetas.
    tag: unidadTag(unidadDelLegajo(results, f.clave)),
    badge: badgeNovLiq(f),
    // Las cuatro bandas del cruce, en la línea de contexto: es lo que dice de
    // una sola lectura si el legajo tiene una diferencia, o algo que ni se miró.
    context: [
      `${f.filas.length} novedad${f.filas.length === 1 ? '' : 'es'} cruzada${f.filas.length === 1 ? '' : 's'}`,
      ...['difiere', 'no_comparable', 'sin_contraparte', 'coincide']
        .filter(b => cuenta[b] > 0)
        .map(b => `${cuenta[b]} ${BANDA_LABEL[b].toLowerCase()}`),
      // Cuántas liquidaciones del mes se sumaron: es el dato que explica por qué
      // el número liquidado no es el de una sola fila del Tabulado (D-042).
      liquidaciones > 1 ? `${liquidaciones} liquidaciones del mes sumadas` : null,
    ],
    marks: MARCAS_NOV_LIQ.filter(m => m.match(f)).map(m => ({ text: m.label, tone: m.tone })),
    amountLabel: 'A revisar',
    amount: f.aRevisar,
    // El rojo lo pinta la PLATA en juego, no la severidad: un legajo cuya única
    // diferencia son tres horas tiene $ 0,00 para revisar, y un 0,00 en rojo se
    // lee como una contradicción. Qué le pasa lo dice el badge y la tira.
    amountTone: f.aRevisar > 0 ? 'error' : (sev === 'error' || sev === 'warn') ? 'warn' : undefined,
    body: {
      // 1. La tira: lo pedido contra lo liquidado. La segunda pastilla dice
      //    cuánto de lo pedido se pudo comparar de verdad por importe — es la
      //    única resta que cierra exacta, y la distancia con la primera es
      //    justamente lo que quedó sin mirar. Las dos diferencias van al final,
      //    cada una con su medida: la cantidad no es plata y no se mide con el
      //    monto del cliente (D-069).
      strip: [
        { label: 'Pedido', value: f.pedidoTotal },
        { label: `Comparado · ${f.conImporte.length} de ${f.filas.length}`, value: f.pedidoComp },
        { label: 'Liquidado', value: f.liquidadoComp, invert: true },
        { label: 'Δ importe', value: f.difImporte, residuo: f.hayDifImporte },
        { label: 'Δ cantidad', value: f.difCantidad, residuo: f.hayDifCantidad },
      ],
      // 2. El detalle: un renglón por novedad, con su CÓDIGO de concepto, las
      //    dos medidas de los dos lados, y —para lo que no se comparó— el motivo
      //    escrito en la misma fila.
      detail: {
        title: 'Novedad por novedad — lo pedido, lo liquidado y por qué',
        columns: [
          { key: 'concepto', label: 'Concepto' },
          { key: 'estado', label: 'Cómo cerró · por qué' },
          { key: 'cantNov', label: 'Cant. pedida', num: true },
          { key: 'cantLiq', label: 'Cant. liq.', num: true },
          { key: 'difCant', label: 'Δ cant.', num: true },
          { key: 'impNov', label: 'Imp. pedido', num: true },
          { key: 'impLiq', label: 'Imp. liq.', num: true },
          { key: 'difImp', label: 'Δ importe', num: true },
        ],
        rows: ordenarNovedades(f.filas).map(x => ({
          concepto: x.rotulo ? `${x.codigo} · ${x.rotulo}` : String(x.codigo),
          estado: estadoTextoNovLiq(x),
          cantNov: x.novCantidad, cantLiq: x.liqCantidad, difCant: x.difCantidad,
          impNov: x.novImporte, impLiq: x.liqImporte, difImp: x.difImporte,
          tone: toneNovLiq(x),
        })),
        foot: { label: 'Δ importe de lo comparado', value: f.difImporte, key: 'difImp' },
      },
      // 3. La conclusión: qué mirar, sin repetir el importe que ya se ve arriba.
      conclusion: conclusionNovLiq(f),
    },
  };
}

/** Peor primero: lo que difiere arriba, después lo que no se pudo comparar o no
 *  tiene contraparte, y al final lo que coincidió. */
const RANGO_BANDA_NL = { difiere: 0, sin_contraparte: 1, no_comparable: 2, coincide: 3 };

function ordenarNovedades(filas) {
  return [...filas].sort((a, b) => {
    const ra = RANGO_BANDA_NL[a.banda] ?? 9;
    const rb = RANGO_BANDA_NL[b.banda] ?? 9;
    if (ra !== rb) return ra - rb;
    return Math.abs(b.difImporte ?? 0) - Math.abs(a.difImporte ?? 0);
  });
}

/**
 * Cómo cerró esa novedad y —cuando no se comparó— por qué, en la misma celda.
 * El motivo va acá y no en un `title`: "no comparable" sin el motivo es lo mismo
 * que no decir nada (D-070).
 */
function estadoTextoNovLiq(x) {
  const banda = BANDA_LABEL[x.banda] || x.banda;
  const motivo = x.motivo ? (MOTIVO_CORTO[x.motivo] || x.motivo) : null;
  const parcial = x.sinLeer ? ' (la otra medida no se puede leer)' : x.parcial ? ' (una sola medida)' : '';
  const comparado = x.comparado && !motivo ? ` — ${COMPARADO_LABEL[x.comparado]}` : '';
  return motivo ? `${banda} — ${motivo}${parcial}` : `${banda}${comparado}${parcial}`;
}

/** Verde suave lo que se pidió de más, rojo suave lo que se liquidó de más. Se
 *  mira el importe, y si esa novedad no lo tiene, la cantidad. */
function toneNovLiq(x) {
  const v = x.difImporte !== null ? x.difImporte : x.difCantidad;
  const eps = x.difImporte !== null ? CENTAVO : CANTIDAD_EPS;
  if (v === null || v === undefined || Math.abs(v) <= eps) return undefined;
  return v > 0 ? 'pos' : 'neg';
}

/** La causa principal, en una línea. */
function badgeNovLiq(f) {
  if (f.difiere.length > 0) {
    const peor = ordenarNovedades(f.difiere)[0];
    // La medida que EFECTIVAMENTE difiere, no la primera que exista: un concepto
    // que cerró en importe y difiere en tres horas mostraba "0,00" en el badge,
    // que es lo contrario de decir qué le pasa al caso.
    const porImporte = peor.difImporte !== null && isDiff(peor.difImporte);
    const v = porImporte ? peor.difImporte : peor.difCantidad;
    const unidad = porImporte ? '' : ' de cantidad';
    return {
      text: `${peor.codigo} ${fmtSigned(v)}${unidad}`,
      title: `${peor.rotulo || peor.codigo}: se pidió ${v !== null && v > 0 ? 'más' : 'menos'} `
        + `${porImporte ? 'plata' : 'cantidad'} de lo que se liquidó.`,
      tone: 'error',
    };
  }
  if (f.nadaComparado) return { text: 'No se pudo comparar nada', tone: 'warn' };
  const soloEsperado = f.filas.every(x => x.motivo === 'sin_liquidacion_esperada');
  if (soloEsperado) return { text: 'Todo declarado sin liquidación', tone: 'info' };
  const sinContra = f.filas.filter(x => x.banda === 'sin_contraparte').length;
  if (sinContra > 0) return { text: `${sinContra} sin contraparte`, tone: 'warn' };
  const noComp = f.filas.filter(x => x.banda === 'no_comparable' || x.sinLeer).length;
  if (noComp > 0) return { text: `${noComp} sin poder comparar`, tone: 'warn' };
  if (f.estado === 'margen') return { text: 'Dentro de la tolerancia', tone: 'info' };
  return { text: 'Todo coincide', tone: 'ok' };
}

/** El tag de contexto: lo que el archivo declara como unidad organizativa. */
/** « de tal archivo», para ubicar una celda cuando se cargaron varios importadores juntos. */
const deArchivo = (x) => (x?.archivo ? ` de ${x.archivo}` : '');

/** La unidad organizativa de un legajo: la del importador, o la del suyo si se cargó uno por unidad. */
function unidadDelLegajo(results, clave) {
  return results.unidadPorLegajo ? (results.unidadPorLegajo[clave] || []).join(' y ') || null : results.unidadOrganizativa;
}

function unidadTag(u) {
  if (!u) return undefined;
  const text = typeof u === 'string' ? u : [u.numero, u.nombre].filter(Boolean).join(' · ');
  return text ? { text } : undefined;
}

/**
 * No un resumen: una instrucción. Descarta lo que ya cerró y —cuando lo que hay
 * es algo que no se pudo comparar— escribe el motivo completo, que es lo único
 * que le dice al analista qué archivo abrir.
 */
function conclusionNovLiq(f) {
  const coinciden = f.filas.filter(x => x.banda === 'coincide' && !x.sinLeer).length;
  const yaCierran = coinciden === 0 ? ''
    : coinciden === 1
      ? ' La otra novedad de este legajo ya coincide: no hace falta mirarla.'
      : ` Las otras ${coinciden} novedades de este legajo ya coinciden: no hace falta mirarlas.`;

  if (f.difiere.length > 0) {
    const peor = ordenarNovedades(f.difiere)[0];
    const cuales = f.difiere.map(x => x.rotulo ? `${x.codigo} (${x.rotulo})` : x.codigo).join(', ');
    const enCantidad = f.hayDifCantidad && !f.hayDifImporte
      ? ' La diferencia está en la CANTIDAD, no en el importe: la cantidad se mide al centésimo y no con el '
        + 'tolerancia del cliente, porque no es plata.'
      : '';
    return {
      tone: 'error',
      title: f.hayDifImporte
        ? `Quedan ${fmtNum(f.aRevisar)} de diferencia en ${f.difiere.length} novedad${f.difiere.length === 1 ? '' : 'es'}`
        : `${f.difiere.length} novedad${f.difiere.length === 1 ? '' : 'es'} no coincide${f.difiere.length === 1 ? '' : 'n'} con la liquidación`,
      text: `Compará el importador contra la liquidación en ${cuales} para este legajo: `
        + `${origenDetalle(peor)}.${enCantidad}`
        + ' Si el importador es el que está mal, se corrige y se vuelve a subir; si la liquidación es la que está '
        + 'mal, va a ajuste.' + yaCierran,
    };
  }

  if (f.nadaComparado) {
    const motivos = [...new Set(f.filas.map(x => x.motivo).filter(Boolean))]
      .map(m => MOTIVO_LABEL[m] || m);
    return {
      tone: 'warn',
      title: 'De este legajo no se pudo comparar ninguna novedad',
      text: `Por qué: ${motivos.join('; ')}. No tener con qué comparar no es aprobar, así que este legajo `
        + 'cuenta como para revisar aunque no tenga ninguna diferencia. Resolvé el motivo —cargá el reporte de '
        + 'Totales de Concepto, mapeá la columna que falta, o marcá el concepto en el Paso 2— y volvé a correr.',
    };
  }

  const sinContra = f.filas.filter(x => x.banda === 'sin_contraparte'
    && x.motivo !== 'sin_liquidacion_esperada');
  const noComp = f.filas.filter(x => x.banda === 'no_comparable' || x.sinLeer);

  if (sinContra.length > 0 || noComp.length > 0) {
    const detalle = [...sinContra, ...noComp].map(x =>
      `${x.codigo}${x.rotulo ? ` (${x.rotulo})` : ''}: ${MOTIVO_LABEL[x.sinLeer ? 'liquidacion_ilegible' : x.motivo] || x.motivo}`);
    return {
      tone: 'warn',
      title: sinContra.length > 0
        ? `${sinContra.length} novedad${sinContra.length === 1 ? '' : 'es'} sin contraparte en la liquidación`
        : `${noComp.length} novedad${noComp.length === 1 ? '' : 'es'} que no se pudo comparar`,
      text: `${detalle.join('. ')}. Ninguna de estas bloquea ni aprueba: se informan con su motivo. `
        + 'Nada se convierte de horas a días ni al revés — si la unidad es la que no coincide, se marca el '
        + 'concepto en el Paso 2 y sale declarado en vez de sin explicar.' + yaCierran,
    };
  }

  const soloEsperado = f.filas.length > 0 && f.filas.every(x => x.motivo === 'sin_liquidacion_esperada');
  if (soloEsperado) {
    return {
      tone: 'info',
      title: 'Todas sus novedades son conceptos que no llegan a la liquidación',
      text: 'Están marcados así en el Paso 2, así que no hay nada que comparar por decisión tuya y no por un '
        + 'hueco de los archivos: por eso este legajo no cuenta como para revisar. Si alguno de estos conceptos '
        + 'sí tenía que liquidarse, saca la marca en el Paso 2 y volvé a correr.',
    };
  }

  const parciales = f.filas.filter(x => x.parcial).length;
  if (f.estado === 'margen') {
    return {
      tone: 'info',
      title: 'Todo queda dentro de la tolerancia del cliente',
      text: 'Las novedades de este legajo no coinciden exactamente pero ninguna diferencia llega al monto '
        + 'configurada. No hay nada que corregir; si querés verlas, bajá la tolerancia.',
    };
  }

  return {
    tone: 'ok',
    title: 'Lo pedido es lo que se liquidó',
    text: (f.filas.length === 1
      ? 'La única novedad de este legajo coincide con la liquidación del período.'
      : `Las ${f.filas.length} novedades de este legajo coinciden con la liquidación del período.`)
      + (parciales > 0
        ? ` Ojo: ${parciales} se comparó por una sola medida (una de las dos, cantidad o importe, la trae un solo `
          + 'archivo), así que la aprobación no es completa.'
        : ''),
  };
}

function renderNovLiqFichas(results, panel) {
  const fichas = buildFichasNovLiq(results);

  renderFichasPanel(panel, {
    fichas,
    unitLabel: 'legajos',
    estadoDe: f => f.estado,
    noAplica: NO_APLICA_FICHA_NL,
    marcas: MARCAS_NOV_LIQ,
    ordenes: [
      { value: 'aRevisar', label: 'Mayor diferencia', compare: (a, b) => b.aRevisar - a.aRevisar },
      { value: 'novedades', label: 'Más novedades cruzadas', compare: (a, b) => b.filas.length - a.filas.length },
      { value: 'legajo', label: 'Legajo', compare: (a, b) => String(a.id).localeCompare(String(b.id), undefined, { numeric: true }) },
      { value: 'nombre', label: 'Nombre', compare: (a, b) => String(a.name).localeCompare(String(b.name)) },
    ],
    getLabel: f => `${f.id} — ${f.name}`,
    getAmount: f => f.aRevisar,
    amountLabel: 'Σ a revisar',
    onExport: (exportEl) => mountNovLiqExportMenu(exportEl, results),
  });
}

/** Los tres ítems del ⬇ Exportar ▾ — el cruce completo, con las cuatro bandas. */
function mountNovLiqExportMenu(exportEl, results) {
  const plano = () => buildCrucePlano(results);
  renderExportMenu(exportEl, {
    onExcel: () => descargarCruce(results),
    onCsv: () => { const p = plano(); downloadCsv(p.headers, p.rows, nombreArchivo(results, 'csv')); },
    onCopy: () => { const p = plano(); copyRowsToClipboard(p.headers, p.rows); },
  });
}


// ── Export ───────────────────────────────────────────────────────────────────

/**
 * El cruce completo, en una matriz. Lleva las CUATRO bandas y todos los
 * conceptos, sin importar qué banda esté mostrando la pantalla.
 */
export function buildCrucePlano(results) {
  const headers = ['Banda', 'Legajo', 'Nombre', 'Codigo', 'Concepto',
    'Cant. novedad', 'Cant. liquidada', 'Dif. cantidad',
    'Imp. novedad', 'Imp. liquidado', 'Dif. importe',
    'Origen cantidad', 'Origen importe', 'Liquidaciones del legajo', 'Motivo', 'Solo en'];
  const rows = (results.filas || []).map(f => [
    BANDA_LABEL[f.banda] || f.banda,
    f.legajo, f.nombre, f.codigo, f.rotulo,
    f.novCantidad, f.liqCantidad, f.difCantidad,
    f.novImporte, f.liqImporte, f.difImporte,
    f.liqCantidadOrigen, f.liqImporteOrigen, f.tabLiquidaciones,
    f.motivo ? (MOTIVO_LABEL[f.motivo] || f.motivo) : COMPARADO_LABEL[f.comparado] || '',
    f.lado === 'solo_novedad' ? 'el importador' : f.lado === 'solo_liquidacion' ? 'la liquidación' : '',
  ]);
  return { headers, rows };
}

function nombreArchivo(results, ext) {
  return `NovedadesVsLiquidacion_${periodSuffix(results.period)}.${ext}`;
}

async function descargarCruce(results) {
  await loadExcelJS();
  const wb = new window.ExcelJS.Workbook();
  const ws = wb.addWorksheet('Cruce');
  const { headers, rows } = buildCrucePlano(results);
  ws.addRow(headers);
  for (const r of rows) ws.addRow(r);
  ws.getRow(1).font = { bold: true };
  // Legajo y código salen como texto: como número se pierden los ceros a la
  // izquierda y `'12-B'` deja de ser el legajo que el cliente escribió.
  ws.getColumn(2).numFmt = '@';
  ws.getColumn(4).numFmt = '@';
  downloadWorkbook(wb, nombreArchivo(results, 'xlsx'), { control: 'Novedades vs Liquidación', period: results.period });
}

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
