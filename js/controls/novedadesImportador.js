// novedadesImportador.js — Generador del importador de novedades de Axton (N1)
//
// El analista sube la planilla de novedades del cliente y la app arma el
// importador `F2_Consolidada` listo para subir a Axton, con el formato de celda
// `cantidad$importe`. Es el frente N1 de la familia de Novedades
// (`specs/familia-novedades-axton.md`, D-070): el error de transcripción
// planilla → importador desaparece por diseño en vez de detectarse después.
//
// **La pantalla de validación es parte del control, no un extra.** Antes de
// descargar nada, el analista ve QUÉ va a entrar al F2 —por legajo, por concepto
// y con sus totales— y QUÉ quedó afuera y por qué. Nada se ignora en silencio
// (D-070): una columna sin código con datos cargados, una fila sin legajo o un
// valor que no es un número salen listados con su motivo, no se descartan.
//
// Cuatro reglas que no se deducen leyendo el código:
//
//   · **El criollo nunca decide solo** (D-039). Si la columna trae código, se
//     usa ése. Si trae sólo el nombre en criollo, el código sale de lo que el
//     analista confirmó en el Paso 2 (`controlConfigs` por
//     `[clientCode+controlId]`) — el catálogo de conceptos del cliente puede
//     sugerirlo, pero la sugerencia no entra al F2 hasta que se la confirma.
//     Hay 17 códigos con rótulo distinto entre dos archivos del mismo cliente y
//     mes: matchear por nombre agarra el equivocado.
//   · **El mapeo se guarda por rótulo, no por letra de columna.** El juego de
//     conceptos cambia mes a mes (Epiroc: 12 columnas en junio, 11 en julio, y
//     se corre todo una letra), así que una config por posición queda mal al mes
//     siguiente sin que nada avise.
//   · **Consolidación por legajo** con `makeLegajoKey` (D-038): la planilla puede
//     traer el mismo empleado en dos filas. Se suman las cantidades y el importe
//     por unidad queda como está; si son dos importes distintos no entran en una
//     celda y se avisa. Una celda vacía no viaja al F2 (no es cero) y `null` no es `0`.
//   · **El archivo lo recibe el analista, no Finanzas.** Puede llevar legajo y
//     nombre; CUIL y CBU no salen de la planilla ni al F2 (D-020).
//
// **El importador ya armado es opcional y sirve para controlar lo generado.** Si
// el analista lo carga, el control compara por legajo + código y devuelve cuatro
// bandas: coincide, difiere, sólo en la planilla del cliente y sólo en el
// importador armado. La tercera es el caso que originó este frente —un empleado
// que estaba en la planilla del cliente y no llegó al importador, sin registro de
// por qué— y por eso sale marcada y no escondida. Sin ese archivo no hay
// comparación, y el resultado lo dice: no es "todo coincide".
//
// **Varias planillas en una corrida** (D-175). SIASA carga una por unidad organizativa. Se controlan todas juntas y sale
// un importador por planilla: Axton los recibe por unidad organizativa, así que juntarlos en un archivo no sirve.
//
// Lo que este control NO hace: no cruza nada contra la liquidación (eso es N2),
// no convierte unidades (D-065) y no deduce el período — lo declara el analista
// en el selector de la app.

import { groupRowsByLegajo } from './consolidate.js';
import { makeLegajoKey } from '../utils/legajo.js';
import { resumenStats, RESUMEN_BLOCKS } from './resumenStats.js';
import { coverageFlags } from './semaforo.js';
import { enumerar } from '../utils/conceptosExcluidos.js';
import { renderResumenDetalle, renderVerdict, renderTiles, renderIssues, renderChecks, diffBadgeHtml }
  from '../ui/resultBlocks.js';
import { renderPlanillaPanel } from '../ui/planillaPanel.js';
import { initTabs } from '../ui/tabs.js';
import { renderExportMenu } from '../ui/exportMenu.js';
import { loadExcelJS, downloadWorkbook, downloadCsv, copyRowsToClipboard } from '../utils/exportData.js';
import { periodSuffix } from '../utils/dates.js';
import { MOTIVO_PARCIAL, CANTIDAD_RARA, uoCorta, nombresDeUnidad } from '../parsers/expNovParser.js';

/**
 * Config del control, guardada por cliente en `controlConfigs` (D-035).
 * Devuelve una copia nueva: el editor del Paso 2 la muta en el lugar.
 */
export const DEFAULT_NOVEDADES_CONFIG = () => ({
  // Unidad organizativa del importador. Se usa la del archivo cuando el archivo
  // la trae; esto es para cuando no la trae (Epiroc, Merz y Geopagos declaran
  // Empresa y no UO) o cuando el analista la corrige.
  uoNro:    '',
  uoNombre: '',
  // rótulo normalizado → código de concepto, confirmado por el analista.
  codigoPorRotulo: {},
  // Rótulos que el analista marcó "no va al importador" (la columna
  // "Observaciones" de Merz, las notas del analista). Quedan afuera a propósito
  // y se informan como tal, no como problema.
  rotulosExcluidos: [],
  // Qué hacer con cada concepto que ya trae código (D-176): 'cantidad' | 'importe' | 'no_va'. Sin declarar, la celda viaja
  // como está escrita: un número solo es una cantidad.
  tratamiento: {},
  // La planilla que viene con un 0 en cada celda sin novedad. En otras el cero es un dato y viaja: por eso se declara.
  cerosNoVan: false,
});

// Cuadre del archivo generado, contra la planilla leída y contra el importador
// ya armado: son chequeos ESTRUCTURALES —¿entró todo lo que se leyó?, ¿dice lo
// mismo que lo que se subió?— y no el monto de diferencia que el analista
// configura por cliente (D-069). Los dos lados son el mismo dato del mismo mes:
// un centavo de diferencia es un error de armado, no una diferencia de criterio,
// y subir el umbral taparía justamente lo que hay que ver. Además del importe se
// comparan cantidades (horas, días): medirlas con un monto en pesos escondería
// tres horas de diferencia detrás de un umbral de $ 100.
const CUADRE_EPS = 0.01;

/**
 * Normaliza un rótulo en criollo para poder guardarlo como clave del mapeo:
 * mayúsculas, sin acentos, espacios (incluido el duro U+00A0) colapsados. No es
 * para decidir qué concepto es: es para reconocer el MISMO rótulo entre el
 * archivo de este mes y lo que el analista confirmó el mes pasado.
 */
export function normalizarRotulo(v) {
  return String(v ?? '')
    .replace(/\u00a0/g, ' ')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .trim().replace(/\s+/g, ' ')
    .toUpperCase();
}

/**
 * El valor de una celda del F2, tal como lo espera Axton.
 *
 * `cantidad$importe` pegados en una celda es el formato normal del importador
 * (visto en Coelsa, Merz, Epiroc, Geopagos y SIASA), no un error de tipeo. Sale
 * como TEXTO porque es texto: si Excel lo interpretara, `1$500` se volvería una
 * moneda. Una cantidad sola sale como número.
 *
 * @returns {string|number|null} `null` si no hay nada que escribir — una celda
 *   vacía no viaja al F2, y no es cero.
 */
export function celdaF2({ cantidad, importe }) {
  if (importe !== null && importe !== undefined) {
    const izq = (cantidad === null || cantidad === undefined) ? '' : numeroF2(cantidad);
    return `${izq}$${numeroF2(importe)}`;
  }
  if (cantidad === null || cantidad === undefined) return null;
  return cantidad;
}

/** La celda para leerla en pantalla. Si la novedad sale en dos importadores, lo que va en cada uno. */
function textoF2(v) {
  if (v.partes) return v.partes.map(textoF2).join(' y ');
  const celda = celdaF2(v);
  return celda === null ? '' : typeof celda === 'number' ? numeroF2(celda) : celda;
}

/** Número con coma decimal y sin separador de miles, como lo escribe Axton. */
function numeroF2(n) {
  const s = String(n);
  // `String()` cae en notación científica con magnitudes extremas; un importe de
  // sueldo nunca llega ahí, pero un archivo raro sí, y `1e-7` no es un importe.
  const plano = s.includes('e') || s.includes('E') ? Number(n).toFixed(12).replace(/0+$/, '').replace(/\.$/, '') : s;
  return plano.replace('.', ',');
}

/** Suma que respeta `null`: si ninguna fila trajo dato, el total es `null`, no `0`. */
function sumaNullable(valores) {
  let total = null;
  let sumandos = 0;
  for (const v of valores) {
    if (v === null || v === undefined) continue;
    total = (total ?? 0) + v;
    sumandos++;
  }
  return sumandos > 1 ? sinRuido(total) : total;
}

/**
 * Saca el ruido que deja sumar decimales (0,1 + 0,2 = 0,30000000000000004), que iría escrito tal cual en el
 * importador. Diez decimales alcanzan; un valor que no se sumó con nada sale con todos los que traía.
 */
function sinRuido(n) {
  return Number(Number(n.toFixed(10)).toPrecision(15));
}

/** Un comentario en la columna «Observaciones»: no es una novedad que se perdió. Si ahí hay un número, puede serlo. */
const esObservacion = (c) => Boolean(c.noParseable) && /^OBS(ERVACION(ES)?)?\b/.test(normalizarRotulo(c.rotulo));

/** Una celda leída que vale cero. La que no se pudo leer no vale cero: no se sabe cuánto vale. */
const esCero = (r) => !r.cantidad && !r.importe && !r.noParseable && !r.parcial && !(r.cantidad === null && r.importe === null);

/** Las columnas sin código que traen algo, con cuántas celdas. Si un cero no es novedad, una columna de ceros está vacía. */
export function columnasConDatos(meta, cfg = {}) {
  const enCero = (c) => (!cfg.cerosNoVan ? 0 : (meta?.celdasSinCodigo || [])
    .filter(x => x.planilla === c.planilla && x.letraCol === c.letra && esCero(x)).length);
  return (meta?.columnasSinCodigo || [])
    .map(c => ({ ...c, celdasCargadas: (c.celdasCargadas || 0) - enCero(c) })).filter(c => c.celdasCargadas > 0);
}

/** Del importador ya armado, lo que se cargó y no entra en la comparación: un archivo entero sin códigos, o columnas sin código con datos. */
function loQueNoSeMiroDelArmado(meta, rows, cfg) {
  if (!meta) return [];
  const conNovedades = new Set(rows.map(r => r.planilla ?? 0));
  const enteros = (meta.planillas || []).flatMap((p, i) => (conNovedades.has(i) ? [] : [i]));
  return [...enteros.map(i => `el archivo ${meta.planillas[i].archivo}, que no trae ninguna novedad con código`),
    ...columnasConDatos(meta, cfg).filter(c => !enteros.includes(c.planilla))
      .map(c => `la columna ${c.letra}${c.rotulo ? ` «${c.rotulo}»` : ''}${c.archivo ? ` de ${c.archivo}` : ''}, que tiene datos y no tiene código`)];
}

/** rótulo normalizado → código que confirmó el analista, sin los rótulos que dejó afuera. */
function codigosPorRotulo(cfg) {
  const excluidos = new Set((cfg.rotulosExcluidos || []).map(normalizarRotulo));
  return new Map(Object.entries(cfg.codigoPorRotulo || {})
    .map(([rotulo, codigo]) => [normalizarRotulo(rotulo), String(codigo ?? '').trim()])
    .filter(([clave, codigo]) => codigo && !excluidos.has(clave)));
}

/** Las novedades con el concepto que les toca: las que traen código y las de una columna que el analista ya resolvió. */
export function novedadesConCodigo(novRows, meta, cfg = {}) {
  const codigos = codigosPorRotulo(cfg);
  return [
    ...(novRows || []).filter(r => !r.parcial),
    ...(meta?.celdasSinCodigo || [])
      .filter(c => codigos.has(normalizarRotulo(c.rotulo)) && !c.noParseable && !c.parcial && !(c.cantidad === null && c.importe === null))
      .map(c => ({ ...c, codigo: codigos.get(normalizarRotulo(c.rotulo)) })),
  ];
}

/** Los conceptos que nadie declaró y parecen plata: saldrían al importador como miles de horas o de días. */
export function conceptosQueParecenPlata(celdas, tratamiento = {}) {
  const porCod = new Map();
  for (const r of celdas) {
    if (r.importe !== null || tratamiento[r.codigo] || !(Math.abs(r.cantidad) >= CANTIDAD_RARA)) continue;
    porCod.set(r.codigo, (porCod.get(r.codigo) || 0) + 1);
  }
  return [...porCod].map(([codigo, n]) => ({ codigo, celdas: n })).sort(porCodigo);
}

// ── El control ────────────────────────────────────────────────────────────────

/**
 * @param {object[]} novRows  parsedRows del lector ExpNov (una fila por celda cargada)
 * @param {object[]} _tabRows sin uso: este control no depende del Tabulado
 * @param {object}   mapping  { period, legajoKeyMode, novedadesMeta, novedadesConfig,
 *   f2ArmadoRows?, f2ArmadoMeta? } — `f2ArmadoRows` son las filas del importador ya armado, el
 *   archivo opcional contra el que se controla lo generado. Con más de un archivo, los dos lados vienen
 *   juntados por `mergeExpNov`.
 */
export function runNovedadesImportador(novRows, _tabRows, mapping) {
  const meta = mapping.novedadesMeta || {};
  const cfg  = { ...DEFAULT_NOVEDADES_CONFIG(), ...(mapping.novedadesConfig || {}) };

  // Una planilla donde lo cargado no se pudo leer no está vacía: sigue, y sale todo en "quedó afuera".
  if (!novRows?.length && !(meta.celdasSinCodigo || []).length && !(meta.noParseables || []).length) {
    return { error: 'La planilla de novedades no trae ninguna novedad cargada: todas las celdas de concepto están vacías.' };
  }

  const planillas = meta.planillas || [];
  const varias    = planillas.length > 1;
  /** El lugar de una fila: el mismo número de fila de otra planilla es otra fila. */
  const lugar = (x) => `${x.planilla ?? 0}|${x.fila}`;

  const keyFn = makeLegajoKey(mapping.legajoKeyMode);
  const excluidos = new Set((cfg.rotulosExcluidos || []).map(normalizarRotulo));
  const mapeoManual = codigosPorRotulo(cfg);

  // ── Qué columna es qué concepto ─────────────────────────────────────────────
  // Primero las que traen código en el archivo; después las que el analista
  // resolvió en el Paso 2. Nada más: una columna sin código y sin confirmación
  // no entra al F2 con un código adivinado.
  const conceptos = new Map();   // codigo → { codigo, rotulo, origen, duplicado, codigoNoNumerico }
  for (const c of (meta.columnas || [])) {
    if (!conceptos.has(c.codigo)) {
      conceptos.set(c.codigo, {
        codigo: c.codigo, rotulo: c.rotulo || '', origen: 'archivo',
        duplicado: !!c.duplicado, codigoNoNumerico: !!c.codigoNoNumerico,
      });
    }
  }

  const columnasResueltas = [];   // columnas sin código que el analista mapeó
  const columnasAfuera    = [];   // las que siguen sin código
  const columnasExcluidas = [];   // las que el analista dejó afuera a propósito
  for (const c of columnasConDatos(meta, cfg)) {
    const clave  = normalizarRotulo(c.rotulo);
    const codigo = mapeoManual.get(clave);
    if (excluidos.has(clave)) { columnasExcluidas.push(c); continue; }
    if (codigo) {
      columnasResueltas.push({ ...c, codigo });
      if (!conceptos.has(codigo)) {
        conceptos.set(codigo, {
          codigo, rotulo: c.rotulo || '', origen: 'catalogo', duplicado: false, codigoNoNumerico: false,
        });
      }
      continue;
    }
    columnasAfuera.push(c);
  }

  // ── Las celdas que entran al F2 ─────────────────────────────────────────────
  // `parsedRows` (las que ya traían código) más las celdas de las columnas que
  // el analista resolvió. Las celdas resueltas que no son un número entran a
  // "quedó afuera": ahí sí importa, porque la columna ya tiene concepto.
  const codigoPorRotuloResuelto = new Map(columnasResueltas.map(c => [normalizarRotulo(c.rotulo), c.codigo]));
  const afuera = [];
  // La celda leída a medias ("2$pend") no entra: el 2 solo es otra novedad, y Axton le calcularía el importe. Ya
  // figura en `noParseables` con su motivo.
  const cargadas = novRows.filter(r => !r.parcial).map(r => ({ ...r }));
  const trato = cfg.tratamiento || {};
  // Lo que se deja afuera a propósito también se cuenta, incluso lo que no se pudo leer: que no viaje no es que no exista.
  const noVan = new Map();
  const dejarAfuera = (codigo, que) => {
    if (!noVan.has(codigo)) noVan.set(codigo, { codigo, rotulo: conceptos.get(codigo)?.rotulo || '', celdas: 0, ilegibles: 0 });
    noVan.get(codigo)[que] += 1;
  };
  let ceros = 0;
  let cerosSinCodigo = 0;

  for (const c of (meta.celdasSinCodigo || [])) {
    const clave  = normalizarRotulo(c.rotulo);
    const codigo = codigoPorRotuloResuelto.get(clave);
    if (!codigo) {                                      // sin código o excluida: ya está contado por columna
      if (cfg.cerosNoVan && !excluidos.has(clave) && esCero(c)) { ceros++; cerosSinCodigo++; }
      continue;
    }
    if (c.noParseable || c.parcial || (c.cantidad === null && c.importe === null)) {
      if (trato[codigo] === 'no_va') { dejarAfuera(codigo, 'ilegibles'); continue; }
      afuera.push({
        motivo: 'valor_no_parseable', legajo: c.legajo, rotulo: c.rotulo, codigo,
        letraCol: c.letraCol, fila: c.fila, archivo: c.archivo, texto: c.texto,
        detalle: c.noParseable || (c.parcial ? MOTIVO_PARCIAL : 'no se pudo leer como número'),
      });
      continue;
    }
    cargadas.push({
      legajo: c.legajo, codigo, cantidad: c.cantidad, importe: c.importe,
      unidadDeclarada: c.unidadDeclarada, fila: c.fila, col: c.col, letraCol: c.letraCol, planilla: c.planilla,
    });
  }

  // Los valores no parseables de columnas que YA tenían código los detectó el
  // lector: viajan tal cual, con su motivo.
  // El lector los ubica por fila y columna; el legajo sale de esa misma fila, para que el empleado cuente en el
  // semáforo como el que tiene algo afuera (spec de la familia de novedades) y no quede en verde.
  const legajoPorFila = new Map((meta.empleados || []).map(e => [lugar(e), e.legajo]));
  for (const v of (meta.noParseables || [])) {
    if (trato[v.codigo] === 'no_va') { dejarAfuera(v.codigo, 'ilegibles'); continue; }
    afuera.push({
      motivo: 'valor_no_parseable', legajo: legajoPorFila.get(lugar(v)) ?? null, rotulo: null, codigo: v.codigo || null,
      letraCol: v.letraCol, fila: v.fila, archivo: v.archivo, texto: v.texto, detalle: v.motivo,
    });
  }
  for (const c of columnasAfuera) {
    const suyas = (meta.celdasSinCodigo || []).filter(x => x.planilla === c.planilla && x.letraCol === c.letra);
    const sonNotas = suyas.length > 0 && suyas.every(esObservacion);
    afuera.push({
      motivo: 'columna_sin_codigo', legajo: null, rotulo: c.rotulo || '(sin rótulo)', codigo: null,
      letraCol: c.letra, fila: null, archivo: c.archivo, texto: null, celdas: c.celdasCargadas,
      detalle: `${c.celdasCargadas} celda${c.celdasCargadas === 1 ? '' : 's'} cargada${c.celdasCargadas === 1 ? '' : 's'} sin código de concepto`
        + (sonNotas ? '. Son comentarios y no marcan a esos legajos: leelos por si alguno pide algo que no está en las otras columnas' : ''),
    });
  }
  for (const f of (meta.filasSinLegajo || [])) {
    afuera.push({
      motivo: 'fila_sin_legajo', legajo: null, rotulo: null, codigo: null,
      letraCol: null, fila: f?.fila ?? f, archivo: f?.archivo, texto: null,
      detalle: 'la fila trae datos pero no tiene legajo: fijate si es una nota o un empleado al que le falta el número',
    });
  }

  // ── Lo que el analista declaró en el Paso 2 sobre cada concepto (D-176) ─────
  const celdas = [];
  for (const r of cargadas) {
    if (esCero(r) && cfg.cerosNoVan) {
      ceros++;
    } else if (trato[r.codigo] === 'no_va') {
      dejarAfuera(r.codigo, 'celdas');
    } else if (trato[r.codigo] === 'importe' && r.importe === null && r.cantidad !== 0) {
      // La plata sin signo pesos: Axton la toma como importe sólo si va «1$importe». El 1 lo pone la app: no se suma.
      celdas.push({ ...r, cantidad: 1, importe: r.cantidad, cantidadPuesta: true });
    } else {
      celdas.push(r);
    }
  }
  // Las novedades del mismo empleado y concepto que no se pueden escribir en una sola celda. No se elige una ni se inventa
  // un importe: quedan afuera las dos y el analista las carga en dos renglones. Por planilla, porque cada una sale en su
  // importador. El importador que genera la app lleva un renglón por legajo.
  const porCelda = new Map();
  for (const r of celdas) {
    const k = `${r.planilla ?? 0}|${keyFn(r.legajo)}|${r.codigo}`;
    if (!porCelda.has(k)) porCelda.set(k, []);
    porCelda.get(k).push(r);
  }
  const partidas = [...porCelda.values()].filter(rows => !enUnaCelda(rows));
  for (const rows of partidas) {
    const [{ legajo, codigo, letraCol, fila, planilla }] = rows;
    const cuales = enumerar(rows.map(r => `${r.cantidadPuesta ? numeroF2(r.importe) : textoF2(r)} (celda ${r.letraCol}${r.fila})`));
    afuera.push({
      motivo: 'en_dos_renglones', legajo, rotulo: null, codigo, letraCol, fila, archivo: planillas[planilla]?.archivo, texto: cuales,
      detalle: `el legajo ${legajo} trae ${cuales}. Axton paga la cantidad por el importe, así que no hay una sola celda que diga `
        + 'las dos cosas: no van en el importador, cargalas en Axton en dos renglones',
    });
    for (const r of rows) celdas.splice(celdas.indexOf(r), 1);
  }
  for (const codigo of Object.keys(trato)) if (trato[codigo] === 'no_va') conceptos.delete(codigo);
  const conceptosQueNoVan = [...noVan.values()].sort(porCodigo);

  const parecenPlata = conceptosQueParecenPlata(celdas, trato).map(c => ({ ...c, rotulo: conceptos.get(c.codigo)?.rotulo || '' }));

  // ── Consolidación por legajo ────────────────────────────────────────────────
  // La planilla puede traer el mismo empleado en dos filas. Se suma, no se pisa
  // — es el bug más caro del repo (D-042). La clave de legajo es la del cliente
  // (D-038) y se resuelve una vez por corrida.
  const nombrePorLegajo = new Map();
  for (const e of (meta.empleados || [])) {
    const k = keyFn(e.legajo);
    if (k && !nombrePorLegajo.has(k)) nombrePorLegajo.set(k, e.apellidoNombre || '');
  }

  const grupos = groupRowsByLegajo(celdas, 'legajo', { keyFn });
  const avisosControl = [];
  const filas = [];
  let legajosConsolidados = 0;
  // Novedades que salen de sumar dos columnas con el mismo código (existe en planillas reales). Puede estar bien o
  // ser la misma novedad cargada dos veces: eso lo sabe el analista.
  const sumadasPorCodigo = new Map();   // codigo → { codigo, columnas: Set, legajos: [] }
  // Un legajo en dos planillas viaja en dos importadores: puede haber cambiado de unidad en el mes, o estar cargado dos
  // veces. No se elige por el analista.
  const legajosEnVarias = [];

  for (const [clave, group] of grupos) {
    // El legajo se escribe en el F2 tal como lo trae la planilla, no
    // normalizado: Axton lo espera como lo conoce el cliente. Si la planilla lo
    // escribe de dos formas distintas ('007' y '7'), se avisa — se consolidó
    // igual, pero alguien tiene que mirarlo.
    // Entre planillas distintas no cuenta: cada importador lo lleva como lo escribe la suya.
    const literales = [...new Set(group.map(r => String(r.legajo)))];
    const porPlanilla = new Set(group.map(r => `${r.planilla ?? 0}|${r.legajo}`)).size;
    if (literales.length > 1 && porPlanilla > new Set(group.map(r => r.planilla ?? 0)).size) {
      avisosControl.push(
        `El mismo empleado aparece escrito de ${literales.length} formas distintas en la planilla `
        + `(${literales.map(l => `"${l}"`).join(', ')}): se consolidó como uno solo. `
        + 'Revisá cuál es la forma que espera Axton.'
      );
    }

    const porConcepto = new Map();
    for (const r of group) {
      if (!porConcepto.has(r.codigo)) porConcepto.set(r.codigo, []);
      porConcepto.get(r.codigo).push(r);
    }
    const valores = new Map();
    let repetido = false;
    for (const [codigo, rows] of porConcepto) {
      const lugares = [...new Set(rows.map(lugar))].map(l => l.split('|')[0]);
      if (new Set(lugares).size < lugares.length) repetido = true;
      // Dos columnas de la MISMA planilla: la misma letra de otra planilla no es la misma columna.
      const letras = [...new Set(rows.map(r => `${r.planilla ?? 0}|${r.letraCol}`))].map(l => l.split('|'));
      const deVariasColumnas = new Set(letras.map(l => l[0])).size < letras.length;
      if (deVariasColumnas) {
        if (!sumadasPorCodigo.has(codigo)) sumadasPorCodigo.set(codigo, { codigo, columnas: new Set(), legajos: [] });
        const suma = sumadasPorCodigo.get(codigo);
        letras.forEach(([p, l]) => suma.columnas.add(varias ? `${l} de ${planillas[p].archivo}` : l));
        suma.legajos.push(literales[0]);
      }
      valores.set(codigo, {
        ...juntarCeldas(rows),
        // Con dos filas del mismo legajo la unidad declarada puede diferir; se
        // informa la de la última celda leída, que es la que gana el formato.
        unidadDeclarada: rows[rows.length - 1].unidadDeclarada,
        celdas: rows.length,
        ...(deVariasColumnas ? { deVariasColumnas: true } : {}),
      });
    }
    if (repetido) legajosConsolidados++;

    const enPlanillas = [...new Set(group.map(r => r.planilla ?? 0))];
    if (enPlanillas.length > 1) {
      legajosEnVarias.push({
        legajo: literales[0], nombre: nombrePorLegajo.get(clave) || '', archivos: enPlanillas.map(p => planillas[p].archivo),
      });
    }

    filas.push({
      legajo: literales[0],
      clave,
      nombre: nombrePorLegajo.get(clave) || '',
      valores,
      ...(varias ? { planillas: enPlanillas } : {}),
    });
  }

  // ── Totales por concepto ────────────────────────────────────────────────────
  const conceptosOrdenados = [...conceptos.values()].sort(porCodigo);
  const totales = conceptosOrdenados.map(c => {
    const conValor = filas.filter(f => f.valores.has(c.codigo));
    return {
      ...c,
      legajos:       conValor.length,
      cantidadTotal: sumaNullable(conValor.map(f => f.valores.get(c.codigo).cantidad)),
      importeTotal:  sumaNullable(conValor.map(f => plataDe(f.valores.get(c.codigo)))),
    };
  }).filter(c => c.legajos > 0);

  // Un concepto con columna en la planilla pero sin ninguna celda cargada no es
  // un error: es un concepto que este mes no se liquidó (D-036). No entra al F2
  // y se informa.
  // Si lo único que traía no se pudo leer, sí estaba cargado: sale en lo que quedó afuera, no acá.
  const conIlegible = new Set(afuera.filter(a => ['valor_no_parseable', 'en_dos_renglones'].includes(a.motivo)).map(a => a.codigo));
  const conceptosSinCarga = conceptosOrdenados
    .filter(c => !totales.some(t => t.codigo === c.codigo) && !conIlegible.has(c.codigo));

  // ── Un importador por planilla ──────────────────────────────────────────────
  // Se arma cada uno con su planilla sola: así lleva sólo sus conceptos y su gente, y cuadra contra lo que ella trae.
  const unidades = varias ? nombresDeUnidad(planillas) : [];
  const porUo = !varias ? null : planillas.map((p, i) => {
    // Sin `planilla`: para esa corrida es la única, y sus celdas resueltas tampoco la llevan.
    const propias = novRows.filter(r => r.planilla === i).map(({ planilla, ...r }) => r);
    const uno = runNovedadesImportador(propias, null, {
      ...mapping,
      novedadesMeta:   p.meta,
      // La unidad que se escribe en el Paso 2 es una sola: con varias planillas vale la que declara cada una.
      novedadesConfig: { ...cfg, uoNro: '', uoNombre: '' },
      f2ArmadoRows:    [],
    });
    return {
      archivo:       p.archivo,
      unidad:        unidades[i],
      uo:            uno.error ? resolverUo(p.meta, DEFAULT_NOVEDADES_CONFIG(), mapping.f2ArmadoMeta) : uno.uo,
      period:        mapping.period || '',
      conceptos:     uno.conceptos || [],
      filas:         uno.filas || [],
      celdasEnF2:    uno.summary?.celdasEnF2 ?? 0,
      importeTotal:  uno.summary?.importeTotal ?? null,
      cantidadTotal: uno.summary?.cantidadTotal ?? null,
      cantidadPuesta: uno.summary?.cantidadPuesta ?? 0,
    };
  });
  // Dos planillas de la misma unidad darían dos archivos con el mismo nombre.
  for (const p of porUo || []) {
    const iguales = porUo.filter(x => f2FileName(x) === f2FileName(p));
    if (iguales.length > 1) iguales.forEach((x, n) => { x.parte = n + 1; });
  }

  // ── Cuadre: ¿entró todo lo que se leyó? ─────────────────────────────────────
  const celdasEnF2   = porUo ? porUo.reduce((acc, p) => acc + p.celdasEnF2, 0) : filas.reduce((acc, f) => acc + f.valores.size, 0);
  const celdasLeidas = cargadas.length + cerosSinCodigo;
  const importeLeido = sumaNullable(celdas.map(plataDe));
  const enF2         = (f) => [...f.valores.values()].reduce((acc, v) => acc + (v.cantidadPuesta || 0), 0);
  const puestas      = porUo ? porUo.reduce((acc, p) => acc + p.cantidadPuesta, 0) : filas.reduce((acc, f) => acc + enF2(f), 0);
  const importeF2    = sumaNullable((porUo || totales).map(t => t.importeTotal));
  // El 1 de «1$importe» que puso la app no está en la planilla: se cuadra sin él.
  const cantidadLeida = sumaNullable([...celdas.filter(r => !r.cantidadPuesta).map(r => r.cantidad), ...(puestas ? [0] : [])]);
  const cantidadF2    = sumaNullable((porUo || totales).map(t => t.cantidadTotal));

  // ── Contra el importador ya armado, si el analista lo cargó ─────────────────
  // Si un cero no es novedad, no lo es en ninguno de los dos lados.
  const armadoRows = mapping.f2ArmadoRows || [];
  // Sin archivo no hay comparación, y eso NO es "todo coincide": sale `null` y la pantalla no muestra cuatro bandas en cero.
  const contra = !armadoRows.length ? null : compararContraF2(filas, armadoRows.filter(r => !(cfg.cerosNoVan && esCero(r))), keyFn,
    partidas.map(([r]) => `${keyFn(r.legajo)}|${r.codigo}`));
  // Se cargó y no trae ninguna novedad con código: tampoco hay comparación, y el analista cree que sí.
  const armadoSinNovedades = Boolean(mapping.f2ArmadoMeta) && !armadoRows.length;
  const armadoSinMirar = armadoSinNovedades ? [] : loQueNoSeMiroDelArmado(mapping.f2ArmadoMeta, armadoRows, cfg);
  if (contra) {
    contra.otraUnidad = legajosEnOtraUnidad(filas, varias ? planillas.map(p => p.meta) : [meta], mapping.f2ArmadoRows, mapping.f2ArmadoMeta, keyFn);
    for (const l of contra.otraUnidad) contra.legajosConDif.add(l.clave);
  }

  const columnasSumadas = [...sumadasPorCodigo.values()].map(c => ({
    ...c, columnas: [...c.columnas], rotulo: conceptos.get(c.codigo)?.rotulo || '',
  }));

  const uo = !porUo ? resolverUo(meta, cfg, mapping.f2ArmadoMeta) : {
    nro: '', nombre: '', etiqueta: 'Unidad Organizativa', cantidad: porUo.length,
    origen: porUo.some(p => p.uo.origen === 'sin_declarar') ? 'sin_declarar' : 'varias',
  };
  const legajosConAfuera = new Set(afuera.filter(a => a.legajo).map(a => keyFn(a.legajo)));
  // Una columna sin código con datos afecta a todos los legajos que tengan algo
  // cargado ahí: no se sabe a quién sin mirar las celdas, y para eso están.
  for (const c of (meta.celdasSinCodigo || [])) {
    const clave = normalizarRotulo(c.rotulo);
    if (excluidos.has(clave) || codigoPorRotuloResuelto.has(clave) || (cfg.cerosNoVan && esCero(c)) || esObservacion(c)) continue;
    if (c.legajo) legajosConAfuera.add(keyFn(c.legajo));
  }

  // Qué legajos tiene que mirar el analista antes de subir el importador: los
  // que tienen algo afuera, más los que difieren contra el importador ya armado.
  // Es una UNIÓN y no una suma: el mismo legajo puede estar en las dos listas.
  const legajosParaRevisar = new Set([...legajosConAfuera, ...(contra?.legajosConDif || [])]);

  return {
    period: mapping.period || '',
    uo,
    empresa: meta.empresa || null,
    sheetName: meta.sheetName || null,
    conceptos: totales,
    conceptosSinCarga,
    filas,
    afuera,
    // Qué legajos tienen algo afuera, por legajo y no sólo contados: es lo que
    // la planilla necesita para poder decir en qué estado cerró cada uno. Va
    // como array (no como Set) para que una corrida guardada se relea igual.
    legajosConAfuera: [...legajosConAfuera],
    ...(porUo ? { porUo, legajosEnVarias } : {}),
    conceptosQueNoVan,
    parecenPlata,
    columnasExcluidas: columnasExcluidas.map(c => ({ letra: c.letra, archivo: c.archivo, rotulo: c.rotulo, celdas: c.celdasCargadas })),
    columnasSumadas,
    contra,
    armadoSinNovedades,
    armadoSinMirar,
    avisos: [...(meta.avisos || []), ...avisosControl],
    summary: {
      legajos:            filas.length,
      legajosConsolidados,
      legajosConAfuera:   legajosConAfuera.size,
      legajosParaRevisar: legajosParaRevisar.size,
      conceptos:          totales.length,
      conceptosSinCarga:  conceptosSinCarga.length,
      conceptosDelCatalogo: totales.filter(c => c.origen === 'catalogo').length,
      celdasEnF2,
      celdasLeidas,
      celdasAfuera:       afuera.filter(a => a.motivo === 'valor_no_parseable').length,
      enDosRenglones:     partidas.length,
      columnasAfuera:     columnasAfuera.length,
      celdasSinCodigo:    columnasAfuera.reduce((acc, c) => acc + (c.celdasCargadas || 0), 0),
      filasSinLegajo:     (meta.filasSinLegajo || []).length,
      novedadesSumadas:   columnasSumadas.reduce((acc, c) => acc + c.legajos.length, 0),
      legajosEnVarias:    legajosEnVarias.length,
      parecenPlata:       parecenPlata.length,
      cerosQueNoVan:      ceros,
      celdasQueNoVan:     conceptosQueNoVan.reduce((acc, c) => acc + c.celdas, 0),
      cantidadPuesta:     puestas,
      importeTotal:       importeF2,
      cantidadTotal:      cantidadF2,
      cuadraImporte:      cuadra(importeLeido, importeF2),
      cuadraCantidad:     cuadra(cantidadLeida, puestas ? cantidadF2 - puestas : cantidadF2),
      importeLeido,
      cantidadLeida,
      // Contra el importador ya armado (sólo si se cargó).
      contraLegajosConDif: contra ? contra.legajosConDif.size : null,
      contraDifiere:       contra ? contra.difiere.length : null,
      contraOtraUnidad:    contra ? contra.otraUnidad.length : null,
      contraSoloGenerado:  contra ? contra.soloGenerado.length : null,
      contraSoloArmado:    contra ? contra.soloArmado.length : null,
    },
  };
}

/** La plata de una novedad: Axton paga la cantidad por el importe de la celda. Sin cantidad escrita, el importe es todo. */
const plataDe = ({ cantidad, importe }) => (importe === null || importe === undefined ? null : (cantidad ?? 1) * importe);

/**
 * Las celdas de una planilla para el mismo empleado y concepto, escritas en una sola; `null` si no se puede.
 *
 * El importe de «cantidad$importe» es el de una unidad: `2$500` y `3$500` son `5$500`, pero `1$500` y `1$300` no son
 * `2$800`, que Axton pagaría 1.600. La plata sin cantidad escrita sí se suma: el 1 de «1$importe» lo pone la app una vez.
 */
function enUnaCelda(rows) {
  const dicen   = rows.filter(r => !esCero(r));
  const conPlata = dicen.filter(r => r.importe !== null);
  if (!conPlata.length) {   // el importe de un «$0» no se le pega a las 8 horas de la otra celda: «8$0» paga cero
    const cuentan = dicen.length ? dicen : rows;
    return { cantidad: sumaNullable(cuentan.map(r => r.cantidad)), importe: sumaNullable(cuentan.map(r => r.importe)) };
  }
  if (conPlata.length < dicen.length) return null;                                   // 8 horas y «1$500»

  const conCantidad = conPlata.filter(r => !r.cantidadPuesta && r.cantidad !== null);
  const sueltas     = conPlata.filter(r => !conCantidad.includes(r));
  const cantidad    = sumaNullable(conCantidad.map(r => r.cantidad));
  if (conCantidad.some(r => r.importe !== conCantidad[0].importe)) return null;
  if (!sueltas.length) return { cantidad, importe: conCantidad[0].importe };
  if (conCantidad.length && cantidad !== 1) return null;                             // «2$500» y $ 300

  const importe = sumaNullable([...sueltas.map(r => r.importe), conCantidad[0]?.importe]);
  if (conCantidad.length) return { cantidad, importe };
  return rows.some(r => r.cantidad !== null) ? { cantidad: 1, importe, cantidadPuesta: 1 } : { cantidad: null, importe };
}

/**
 * Una novedad con todas sus celdas. Las de varias planillas salen en varios importadores: acá se juntan para mostrarlas y
 * compararlas, con el importe por unidad que da la misma plata. El armado a mano también puede traer dos renglones que no
 * entran en una celda.
 */
function juntarCeldas(rows) {
  const partes = [...new Set(rows.map(r => r.planilla ?? 0))].flatMap((p) => {
    const suyas = rows.filter(r => (r.planilla ?? 0) === p);
    return enUnaCelda(suyas) || suyas;
  });
  if (partes.length === 1) return partes[0];
  const cantidad = sumaNullable(partes.map(p => p.cantidad));
  const plata    = sumaNullable(partes.map(plataDe));
  const mismo    = partes.every(p => p.importe === partes[0].importe);
  return {
    cantidad,
    importe: mismo ? partes[0].importe : plata === null || !cantidad ? plata : plata / cantidad,
    cantidadPuesta: partes.reduce((acc, p) => acc + (p.cantidadPuesta ? 1 : 0), 0),
    partes,
  };
}

/**
 * El importador generado contra el que ya se armó a mano, por legajo + código.
 *
 * Consolida por legajo **los dos lados** con la misma clave (D-042): el archivo
 * ya armado puede traer el mismo legajo en dos filas igual que la planilla, y con
 * un lado sumado y el otro pisado el control informa diferencias que no existen.
 *
 * Cuatro bandas: coincide, difiere, sólo en el generado y sólo en el armado. La
 * tercera es el caso que originó este frente —un empleado que está en la
 * planilla del cliente y no llegó al importador— y por eso sale marcada, no
 * escondida.
 */
function compararContraF2(filas, f2Rows, keyFn, yaListadas = []) {
  const armado = new Map();   // clave de legajo → Map(codigo → { cantidad, importe })
  for (const [clave, group] of groupRowsByLegajo(f2Rows, 'legajo', { keyFn })) {
    const porConcepto = new Map();
    for (const codigo of new Set(group.map(r => r.codigo))) {
      const { cantidad, importe } = juntarCeldas(group.filter(r => r.codigo === codigo));
      porConcepto.set(codigo, { cantidad, importe });
    }
    armado.set(clave, porConcepto);
  }

  const coincide = [], difiere = [], soloGenerado = [], soloArmado = [];
  const legajosConDif = new Set();
  // Las que quedaron afuera por no entrar en una celda ya están marcadas: la planilla sí las trae.
  const vistos = new Set(yaListadas);

  for (const f of filas) {
    const delArmado = armado.get(f.clave);
    for (const [codigo, v] of f.valores) {
      vistos.add(`${f.clave}|${codigo}`);
      const otro = delArmado?.get(codigo);
      if (!otro) {
        soloGenerado.push({ legajo: f.legajo, nombre: f.nombre, codigo, ...v });
        legajosConDif.add(f.clave);
        continue;
      }
      // `null` no es `0`: una cantidad ausente de un lado y presente del otro es
      // una diferencia, y dos ausentes no se comparan.
      const difCantidad = diferencia(v.cantidad, otro.cantidad);
      const difImporte  = diferencia(v.importe, otro.importe);
      const fila = {
        legajo: f.legajo, nombre: f.nombre, codigo,
        cantidadGenerada: v.cantidad, cantidadArmada: otro.cantidad, difCantidad,
        importeGenerado:  v.importe,  importeArmado:  otro.importe,  difImporte,
      };
      if (difCantidad === 'difiere' || difImporte === 'difiere'
          || (typeof difCantidad === 'number' && Math.abs(difCantidad) > CUADRE_EPS)
          || (typeof difImporte === 'number' && Math.abs(difImporte) > CUADRE_EPS)) {
        difiere.push(fila);
        legajosConDif.add(f.clave);
      } else {
        coincide.push(fila);
      }
    }
  }

  const nombrePorClave = new Map(filas.map(f => [f.clave, f.legajo]));
  for (const [clave, porConcepto] of armado) {
    for (const [codigo, v] of porConcepto) {
      if (vistos.has(`${clave}|${codigo}`)) continue;
      soloArmado.push({ legajo: nombrePorClave.get(clave) || clave, nombre: '', codigo, ...v });
      legajosConDif.add(clave);
    }
  }

  return { coincide, difiere, soloGenerado, soloArmado, legajosConDif };
}

/**
 * Diferencia entre dos valores del mismo concepto. `'difiere'` cuando uno está y
 * el otro no —eso no es una diferencia de importe, es una novedad que falta de un
 * lado—, `null` cuando ninguno de los dos lados lo trae (no hay nada que
 * comparar) y el número cuando los dos están.
 */
function diferencia(a, b) {
  const hayA = a !== null && a !== undefined;
  const hayB = b !== null && b !== undefined;
  if (!hayA && !hayB) return null;
  if (hayA !== hayB) return 'difiere';
  return a - b;
}

function cuadra(a, b) {
  if (a === null && b === null) return true;
  if (a === null || b === null) return false;
  return Math.abs(a - b) <= CUADRE_EPS;
}

/** Los códigos son numéricos casi siempre; `SAL BAS` existe y ordena al final. */
function porCodigo(a, b) {
  const na = Number(a.codigo), nb = Number(b.codigo);
  const aNum = !isNaN(na), bNum = !isNaN(nb);
  if (aNum && bNum) return na - nb;
  if (aNum) return -1;
  if (bNum) return 1;
  return String(a.codigo).localeCompare(String(b.codigo));
}

/**
 * De dónde sale la unidad organizativa del F2. La declara el archivo (fila 1) o
 * el analista en el Paso 2; si no la declara nadie, el F2 se genera igual pero
 * lo dice — no se inventa un número de UO.
 */
function resolverUo(meta, cfg, f2Meta = null) {
  const delAnalista = String(cfg.uoNombre || '').trim() || String(cfg.uoNro || '').trim();
  if (delAnalista) {
    return {
      nro:      String(cfg.uoNro || '').trim(),
      nombre:   String(cfg.uoNombre || '').trim(),
      origen:   'analista',
      etiqueta: 'Unidad Organizativa',
    };
  }
  // El lector devuelve `{ numero, nombre }` para la UO y el nombre suelto para
  // Empresa: son las dos formas que trae la fila 1 según el cliente.
  // El rótulo «Unidad Organizativa» solo, sin número ni nombre al lado, no declara nada.
  if (meta.unidadOrganizativa?.numero || meta.unidadOrganizativa?.nombre) {
    return {
      nro:      String(meta.unidadOrganizativa.numero ?? '').trim() || numeroSegunArmado(meta.unidadOrganizativa.nombre, f2Meta),
      nombre:   String(meta.unidadOrganizativa.nombre ?? '').trim(),
      origen:   'archivo',
      etiqueta: 'Unidad Organizativa',
    };
  }
  if (meta.empresa) {
    return { nro: '', nombre: String(meta.empresa).trim(), origen: 'archivo', etiqueta: 'Empresa' };
  }
  return { nro: '', nombre: '', origen: 'sin_declarar', etiqueta: 'Unidad Organizativa' };
}

/** La planilla de SIASA trae el nombre de la unidad y no el número; el importador que baja de Axton trae los dos. */
function numeroSegunArmado(nombre, f2Meta) {
  const clave = normalizarRotulo(nombre);
  if (!clave) return '';
  const nros = unidadesDelArmado(f2Meta).filter(u => normalizarRotulo(u?.nombre) === clave)
    .map(u => String(u.numero ?? '').trim()).filter(Boolean);
  // Dos importadores con el mismo nombre y distinto número: no se elige uno.
  return new Set(nros).size === 1 ? nros[0] : '';
}

const unidadesDelArmado = (f2Meta) =>
  (f2Meta?.planillas ? f2Meta.planillas.map(p => p.meta) : [f2Meta]).map(m => m?.unidadOrganizativa || null);

/**
 * Los legajos que en el importador ya armado están en otra unidad que en la planilla. Sus novedades coinciden, pero
 * Axton recibe un importador por unidad: el de la suya sale sin ellos. Sólo se afirma cuando la unidad de la planilla
 * está también entre las del armado: si el nombre viene escrito de otra forma no hay con qué comparar.
 */
function legajosEnOtraUnidad(filas, novMetas, f2Rows, f2Meta, keyFn) {
  const delArmado = unidadesDelArmado(f2Meta).map(u => normalizarRotulo(u?.nombre));
  const deLaPlanilla = novMetas.map(m => normalizarRotulo(m?.unidadOrganizativa?.nombre));
  const dondeEsta = new Map();
  for (const r of f2Rows) {
    const clave = keyFn(r.legajo);
    if (!dondeEsta.has(clave)) dondeEsta.set(clave, new Set());
    dondeEsta.get(clave).add(delArmado[r.planilla ?? 0]);
  }
  return filas.filter((f) => {
    const suyas = (f.planillas || [0]).map(i => deLaPlanilla[i]);
    const enElArmado = dondeEsta.get(f.clave);
    return enElArmado && !enElArmado.has('') && suyas.every(u => u && delArmado.includes(u) && !enElArmado.has(u));
  }).map(f => ({
    legajo: f.legajo, clave: f.clave, nombre: f.nombre,
    armado: unidadesDelArmado(f2Meta).filter(u => dondeEsta.get(f.clave).has(normalizarRotulo(u?.nombre))).map(uoCorta).join(' y '),
  }));
}

/**
 * Lo que el importador ya armado enseña de la planilla: qué conceptos traen la plata sin signo pesos, cuáles no van, qué
 * código es una columna que no lo dice, y si los ceros son novedades. Es una propuesta para el Paso 2 y la confirma el
 * analista: un concepto que falta en el armado también puede ser un olvido.
 *
 * Queda guardada para los meses siguientes, así que ante una sola contradicción no se propone nada.
 *
 * @param {object} [extra]
 * @param {object} [extra.f2Meta]  metadata del armado: la gente que lista, tenga o no novedades
 * @param {object} [extra.config]  lo que el analista ya contestó
 * @returns {{ importe: string[], noVa: string[], codigos: {rotulo:string, codigo:string, importe:boolean}[],
 *   cerosNoVan: boolean } | null} `importe` en un código: esa columna, además, es plata. `null` si no hay con qué comparar, o si no hay nada que proponer.
 */
export function sugerirSegunArmado(novRows, meta, f2Rows, keyFn, { f2Meta = null, config = {} } = {}) {
  if (!novRows?.length || !f2Rows?.length) return null;
  const clave = (r, codigo = r.codigo) => `${keyFn(r.legajo)}|${codigo}`;
  const sumar = (rows) => {
    const porClave = new Map();
    for (const r of rows) {
      const n = porClave.get(clave(r)) || { legajo: r.legajo, codigo: r.codigo, cantidad: null, importe: null };
      n.cantidad = sumaNullable([n.cantidad, r.cantidad]);
      n.importe  = sumaNullable([n.importe, r.importe]);
      porClave.set(clave(r), n);
    }
    return porClave;
  };
  const armado = sumar(f2Rows);
  const conCodigo = novedadesConCodigo(novRows, meta, config);
  const vale   = (r) => r.importe ?? r.cantidad;
  const igual  = (r, otro) => otro && Math.abs(vale(otro) - vale(r)) <= CUADRE_EPS && (r.importe === null || otro.importe !== null);
  // La plata que el armado lleva como «1$importe»: con otra cantidad, el armado dice algo que la planilla no trae.
  const esPlata = (r, otro) => r.importe === null && igual(r, otro) && otro.importe !== null && (otro.cantidad ?? 1) === 1;

  const gente = new Set([...(f2Meta?.empleados || []), ...f2Rows].map(e => keyFn(e.legajo)));
  /** Si el armado cubre a esa gente. El de otra unidad, o uno a medio hacer, no dice que un concepto no va. */
  const cubre = (legajos) => legajos.filter(l => !gente.has(keyFn(l))).length * 10 <= legajos.length;

  // ── Si un cero es una novedad ── Un cero suelto, o el de alguien que el armado no tiene, no dice nada.
  const leido  = sumar(conCodigo);
  const enCero = [...leido.values()].filter(r => esCero(r) && gente.has(keyFn(r.legajo)));
  const cerosNoVan = enCero.length >= 3 && enCero.every(r => !armado.has(clave(r))) && ![...armado.values()].some(r => vale(r) === 0);

  // ── Qué código es una columna que no lo dice ── El único que en el armado tiene los mismos valores para los mismos
  // legajos. Con menos de tres celdas, o con todas iguales, puede ser casualidad. Y si la planilla ya trae ese concepto
  // para alguno de ellos, la columna es otra cosa (una «Suma total»): sumarla lo duplicaría.
  const contestados = new Set([...codigosPorRotulo(config).keys(), ...(config.rotulosExcluidos || []).map(normalizarRotulo)]);
  const porRotulo = new Map();
  for (const c of (meta?.celdasSinCodigo || [])) {
    const rotulo = normalizarRotulo(c.rotulo);
    if (!rotulo || contestados.has(rotulo)) continue;
    if (!porRotulo.has(rotulo)) porRotulo.set(rotulo, []);
    porRotulo.get(rotulo).push(c);
  }
  const candidatos = [];
  for (const todas of porRotulo.values()) {
    // Lo ilegible, o un cero que entraría como novedad: no se propone una columna que después hay que revisar a mano.
    if (todas.some(c => c.noParseable || c.parcial) || (!cerosNoVan && !config.cerosNoVan && todas.some(esCero))) continue;
    const celdas = todas.filter(c => vale(c));
    const legajos = celdas.map(c => keyFn(c.legajo));
    if (celdas.length < 3 || new Set(celdas.map(vale)).size < 2 || new Set(legajos).size < legajos.length) continue;
    const posibles = [...new Set(f2Rows.map(r => r.codigo))]
      .filter(cod => celdas.every(c => igual(c, armado.get(clave(c, cod))) && !vale(leido.get(clave(c, cod)) || {})));
    if (posibles.length === 1) candidatos.push({ rotulo: todas[0].rotulo, codigo: posibles[0], celdas, legajos });
  }
  // Dos columnas que serían el mismo concepto de la misma gente: una es copia de la otra, y no se sabe cuál.
  const unicos = candidatos.filter(a => !candidatos.some(b => b !== a && b.codigo === a.codigo && b.legajos.some(l => a.legajos.includes(l))));

  // ── Qué es plata y qué no va ── Con todo lo que quedaría en cada concepto, también lo de esas columnas.
  const votos = new Map();   // codigo → { plata, otra, legajos }
  const de = (codigo) => votos.get(codigo) || votos.set(codigo, { plata: 0, otra: 0, legajos: [] }).get(codigo);
  for (const r of sumar([...conCodigo, ...unicos.flatMap(u => u.celdas.map(c => ({ ...c, codigo: u.codigo })))]).values()) {
    if (esCero(r)) continue;
    const otro = armado.get(clave(r));
    const v = de(r.codigo);
    v.legajos.push(r.legajo);
    if (esPlata(r, otro)) v.plata++;
    else if (otro && r.importe === null) v.otra++;
  }
  // Una columna de fechas («Inicio», «Fin») no trae ningún número. Lo demás que no se pudo leer puede ser una novedad mal
  // escrita: eso se corrige, no se deja afuera.
  const legajoPorFila = new Map((meta?.empleados || []).map(e => [`${e.planilla ?? 0}|${e.fila}`, e.legajo]));
  const ilegibles = new Set();
  for (const n of (meta?.noParseables || [])) {
    if (!n.codigo) continue;
    if (!/^es una fecha/.test(n.motivo || '')) { ilegibles.add(n.codigo); continue; }
    const legajo = legajoPorFila.get(`${n.planilla ?? 0}|${n.fila}`);
    if (legajo !== undefined) de(n.codigo).legajos.push(legajo);
  }

  const esImporte = (cod) => votos.get(cod)?.plata > 0 && votos.get(cod).otra === 0;
  // La columna que en el armado es plata, en un concepto que para otros legajos es cantidad, no se puede declarar.
  const codigos = unicos
    .filter(u => esImporte(u.codigo) || !u.celdas.some(c => esPlata(c, armado.get(clave(c, u.codigo)))))
    .map(({ rotulo, codigo }) => ({ rotulo, codigo, importe: esImporte(codigo) }));

  const enLaPlanilla = new Set((meta?.columnas || []).map(c => c.codigo));
  // La columna vacía en el armado también cuenta como que está: ahí es más probable un olvido.
  const enElArmado = new Set([...f2Rows, ...(f2Meta?.columnas || [])].map(r => r.codigo));
  const delMes = [...votos.keys()].filter(c => enLaPlanilla.has(c)).sort((a, b) => porCodigo({ codigo: a }, { codigo: b }));
  const importe = delMes.filter(c => esImporte(c) && !codigos.some(x => x.codigo === c));
  const noVa    = delMes.filter(c => !enElArmado.has(c) && !ilegibles.has(c) && votos.get(c).legajos.length && cubre(votos.get(c).legajos));

  return importe.length || noVa.length || codigos.length || cerosNoVan ? { importe, noVa, codigos, cerosNoVan } : null;
}

// ── El archivo generado ───────────────────────────────────────────────────────

/**
 * Las columnas que Axton pone antes de los conceptos, en el importador que baja con la gente de cada unidad. Visto en los
 * cuatro de SIASA y en dos de POP: siempre las mismas nueve. La app llena las dos que sabe y deja las otras vacías, igual
 * que uno de los de POP, que el equipo guardó «para importar».
 */
const COLUMNAS_FIJAS_F2 = ['Legajo', 'LNodNro', 'Apellido y Nombres', 'Cliente', 'U.O. Cliente', 'Sueldo', 'Fecha Ingreso', 'Fecha Egreso', 'Fecha Ultimo Pago'];

/** Axton escribe legajos y códigos como número. El que perdería algo al pasarlo (un cero adelante, una letra) va como texto. */
const numeroSiSePuede = (v) => (/^[1-9]\d{0,14}$/.test(String(v)) ? Number(v) : v);

/**
 * El importador F2 como matriz de filas, tal como va a la hoja. Función pura a
 * propósito: es lo que se puede verificar en un test contra el F2 real del
 * cliente sin abrir un navegador, y es lo que el lector ExpNov tiene que poder
 * volver a leer (el ida y vuelta está escrito como assert).
 *
 * Layout, tal como salió del relevamiento de los F2 reales: fila 1 la metadata
 * de la UO, fila 2 el encabezado (las nueve columnas fijas y un código por
 * concepto) y desde la fila 3 un empleado por fila. El F2 **no** lleva fila de
 * nombres en criollo: los de SIASA y Merz —los dos pilotos— traen sólo códigos.
 */
export function buildF2Aoa(results, { fecha = '' } = {}) {
  const codigos = results.conceptos.map(c => c.codigo);
  const etiqueta = results.uo.etiqueta === 'Empresa' ? 'Empresa' : 'Unidad Organizativa';

  const aoa = [
    [etiqueta, results.uo.nro || '', results.uo.nombre || '', 'Fecha', fecha],
    [...COLUMNAS_FIJAS_F2, ...codigos.map(numeroSiSePuede)],
  ];
  for (const f of results.filas) {
    aoa.push([
      ...COLUMNAS_FIJAS_F2.map(c => (c === 'Legajo' ? numeroSiSePuede(f.legajo) : c === 'Apellido y Nombres' ? f.nombre || '' : null)),
      ...codigos.map(cod => {
        const v = f.valores.get(cod);
        return v ? celdaF2(v) : null;
      }),
    ]);
  }
  return aoa;
}

/** Nombre del archivo: el que usa el analista para archivarlo por UO y período. */
export function f2FileName(results) {
  const uo = (uoCorta(results.uo) || 'SIN_UO')
    .replace(/[^A-Za-z0-9 _-]/g, '').trim().replace(/\s+/g, '_').toUpperCase();
  return `F2_Consolidada_${uo}_${periodSuffix(results.period)}${results.parte ? `_${results.parte}` : ''}.xlsx`;
}

/** Los importadores de la corrida: uno, o uno por planilla (los que quedaron sin ninguna novedad no se bajan). */
function importadores(results) {
  return results.porUo ? results.porUo.filter(p => p.celdasEnF2 > 0) : [results];
}

async function descargarTodos(results) {
  for (const uno of importadores(results)) await descargarF2(uno);
}

async function descargarF2(results) {
  await loadExcelJS();
  const wb = new window.ExcelJS.Workbook();
  wb.creator = 'H&A Controles Nómina';
  wb.created = new Date();
  const ws = wb.addWorksheet('F2_Consolidada');

  const hoy = new Date();
  const dos = n => String(n).padStart(2, '0');
  const fecha = `${dos(hoy.getDate())}/${dos(hoy.getMonth() + 1)}/${hoy.getFullYear()} ${dos(hoy.getHours())}:${dos(hoy.getMinutes())}:${dos(hoy.getSeconds())}`;
  for (const fila of buildF2Aoa(results, { fecha })) {
    ws.addRow(fila.map(v => (v === null ? null : v)));
  }
  ws.getRow(2).font = { bold: true };
  ws.getColumn(1).width = 12;
  ws.getColumn(3).width = 32;

  await downloadWorkbook(wb, f2FileName(results));
}

// ── Tarjeta colapsada ─────────────────────────────────────────────────────────

export function summarizeNovedadesImportador(results) {
  if (results.error) {
    return {
      status: 'warning', sinControlar: true, headline: results.error, insights: [],
      unit: null, unitsTotal: null, unitsWithDiff: null,
      diffTotalAmount: null, worstCase: null, contextNote: null,
      resumen: resumenStats({ unit: null, rows: [], notApplicable: RESUMEN_BLOCKS }),
    };
  }

  const s = results.summary;
  const insights = [];
  if (s.columnasAfuera > 0) {
    insights.push({ type: 'warning', label: 'columnas sin código que no entran al importador', value: s.columnasAfuera });
  }
  if (s.celdasAfuera > 0) {
    insights.push({ type: 'warning', label: 'valores que no se pudieron leer', value: s.celdasAfuera });
  }
  if (s.enDosRenglones > 0) {
    insights.push({ type: 'warning', label: s.enDosRenglones === 1 ? 'novedad para cargar en dos renglones' : 'novedades para cargar en dos renglones', value: s.enDosRenglones });
  }
  if (results.armadoSinNovedades) {
    insights.push({ type: 'warning', label: 'el importador ya armado no trae ninguna novedad con código', value: '—' });
  }
  for (const x of results.armadoSinMirar || []) insights.push({ type: 'warning', label: `del importador ya armado no se comparó ${x}`, value: '—' });
  if (s.filasSinLegajo > 0) {
    insights.push({ type: 'warning', label: 'filas con datos sin legajo', value: s.filasSinLegajo });
  }
  if (s.novedadesSumadas > 0) {
    insights.push({ type: 'warning', label: 'novedades que suman dos columnas con el mismo código', value: s.novedadesSumadas });
  }
  if (s.parecenPlata > 0) {
    insights.push({ type: 'warning', label: s.parecenPlata === 1 ? 'concepto parece plata y viaja como cantidad' : 'conceptos parecen plata y viajan como cantidad', value: s.parecenPlata });
  }
  if (s.contraOtraUnidad > 0) {
    insights.push({ type: 'warning', label: 'legajos que en el importador armado están en otra unidad organizativa', value: s.contraOtraUnidad });
  }
  if (s.legajosEnVarias > 0) {
    insights.push({ type: 'warning', label: s.legajosEnVarias === 1 ? 'legajo está en más de una planilla' : 'legajos están en más de una planilla', value: s.legajosEnVarias });
  }
  if (s.legajosConsolidados > 0) {
    insights.push({ type: 'info', label: 'legajos que venían repetidos y se sumaron', value: s.legajosConsolidados });
  }
  if (results.contra) {
    if (s.contraDifiere > 0) {
      insights.push({ type: 'warning', label: 'novedades que difieren contra el importador ya armado', value: s.contraDifiere });
    }
    if (s.contraSoloGenerado > 0) {
      insights.push({ type: 'warning', label: 'novedades de la planilla que no están en el importador armado', value: s.contraSoloGenerado });
    }
    if (s.contraSoloArmado > 0) {
      insights.push({ type: 'warning', label: 'novedades del importador armado que no están en la planilla', value: s.contraSoloArmado });
    }
  }
  if (results.uo.origen === 'sin_declarar') {
    insights.push({ type: 'warning', label: 'el importador sale sin unidad organizativa', value: '—' });
  }

  const cuadra = s.cuadraImporte && s.cuadraCantidad;
  // La unidad es el legajo: cuántos empleados quedan con algo sin entrar al
  // importador. Si el archivo generado no cuadra contra la planilla leída, el
  // importador entero es sospechoso y se marcan todos.
  // El total incluye al legajo que no llegó al F2 porque lo único que tenía quedó
  // afuera: si no, podría haber más legajos para revisar que legajos.
  const marcados = legajosMarcados(results);
  const paraRevisarKeys = new Set([...marcados.conAfuera, ...marcados.conDifF2]);
  const clavesEnF2 = new Set(results.filas.map(f => f.clave));
  const unitsTotal    = s.legajos + [...paraRevisarKeys].filter(k => !clavesEnF2.has(k)).length;
  const unitsWithDiff = cuadra ? s.legajosParaRevisar : unitsTotal;
  // Lo que no se pudo leer no siempre tiene un legajo al que cargárselo (la fila
  // sin legajo): el piso amarillo es lo que impide el verde en ese caso (D-073).
  const afuera = quedoAfuera(s);
  const sumadas = s.novedadesSumadas > 0
    ? `${s.novedadesSumadas} ${s.novedadesSumadas === 1 ? 'novedad suma' : 'novedades suman'} dos columnas con el mismo código`
    : '';
  const enVarias = s.legajosEnVarias > 0
    ? `${s.legajosEnVarias} ${s.legajosEnVarias === 1 ? 'legajo está' : 'legajos están'} en más de una planilla`
    : '';
  const plata = s.parecenPlata > 0
    ? `${s.parecenPlata} concepto${s.parecenPlata === 1 ? ' parece' : 's parecen'} plata y viaja${s.parecenPlata === 1 ? '' : 'n'} como cantidad`
    : '';
  // El que cargó el armado espera una comparación: si no se pudo hacer, no sale en verde.
  const sinArmado = results.armadoSinNovedades ? 'no se comparó contra el importador ya armado, que no trae ninguna novedad con código'
    : results.armadoSinMirar?.length ? `del importador ya armado no se comparó ${enumerar(results.armadoSinMirar)}` : '';
  const cobertura = coverageFlags({ compared: s.celdasEnF2, uncompared: afuera || sumadas || enVarias || plata || sinArmado ? 1 : 0 });

  // Los legajos que hay que mirar, como filas y no sólo como conteo: es lo que
  // `resumenStats` necesita para el corte de la escala y para las claves
  // cruzadas de 3b. Mismo criterio que `unitsWithDiff` de arriba: si el
  // archivo no cuadra contra la planilla leída, TODOS los legajos se marcan.
  //
  // Deuda conocida: un legajo cuya ÚNICA novedad cayó en una columna sin
  // código nunca llega a tener fila en `results.filas` (esa lista sale de
  // `celdas`, que sólo trae lo que YA tiene concepto resuelto) — cuenta para
  // `unitsWithDiff` pero no aparece en el corte por UO ni en el top: no hay
  // fila con nombre que ofrecerle. No se inventa una.
  const rowsParaRevisar = cuadra
    ? results.filas.filter(f => paraRevisarKeys.has(f.clave))
    : results.filas;

  return {
    status:   (cuadra && unitsWithDiff === 0 && !afuera && !sumadas && !enVarias && !plata && !sinArmado && results.uo.origen !== 'sin_declarar') ? 'success' : 'warning',
    ...cobertura,
    warnText: !cobertura.semaforoFloor ? null : afuera ? 'quedó algo afuera' : plata ? 'hay plata que viaja como cantidad' : sumadas ? 'hay columnas repetidas' : enVarias ? 'hay legajos en dos planillas' : 'falta comparar contra el armado',
    headline: cobertura.sinControlar
      ? `Ninguna novedad entró al importador${afuera ? `: quedó afuera ${afuera}` : ''}. Revisá si es la planilla correcta.`
      : `${s.legajos} legajo${s.legajos === 1 ? '' : 's'} · ${s.conceptos} concepto${s.conceptos === 1 ? '' : 's'} · ${results.porUo ? `${importadores(results).length} importadores F2 generados` : 'importador F2 generado'}`
        + (afuera ? ` · quedó afuera: ${afuera}.` : '')
        + (sumadas ? ` · ${sumadas}.` : '')
        + (enVarias ? ` · ${enVarias}.` : '')
        + (plata ? ` · ${plata}.` : '')
        + (sinArmado ? ` · ${sinArmado}.` : ''),
    insights,
    unit: 'legajo',
    unitsTotal,
    unitsWithDiff,
    diffTotalAmount: null,
    worstCase: null,
    contextNote: cuadra
      ? `entran ${s.celdasEnF2} novedades de las ${s.celdasLeidas} leídas en ${results.porUo ? `las ${results.porUo.length} planillas` : 'la planilla'}`
        + `${aProposito(s) ? `, ${aProposito(s)} no van a propósito` : ''}${afuera ? ' y quedó algo afuera' : ''}`
      : 'el importador no cuadra contra la planilla leída — no lo subas sin revisar',
    // El puente de este control no es un cruce de dos totales: es qué entró al
    // F2 y qué quedó afuera, con motivo — ya lo calcula `run()` (afuera[]).
    // byGroup es la UO del archivo: la tarjeta compartida del tablero ("En qué
    // empresa") sólo lee la clave `empresa` de `byGroup` — se declara con ese
    // nombre a propósito, aunque acá el grupo es la UO y no una razón social.
    // Con una sola planilla hay un único valor y se dibuja como una sola barra al 100 %:
    // es cierto y no estorba (mismo criterio que Netos con un solo Tabulado).
    // Sin signo ni magnitud (S=no del mapa): no hay "para qué lado" ni tramos
    // que declarar, y la barra de este corte se escala por legajos, no por
    // plata (ver `porMonto` en `buildGroupCardHtml`).
    resumen: resumenStats({
      unit: 'legajo',
      rows: rowsParaRevisar,
      allRows: results.filas,
      key: (f) => f.clave,
      unitLabel: (f) => f.nombre,
      group: { empresa: (f) => (results.porUo ? unidadesDe(results, f) : results.uo.nombre || results.uo.nro || null) },
      bridge: novedadesImportadorBridge(results),
      notApplicable: ['signed', 'buckets', 'cause', 'top'],
    }),
  };
}

/** Las celdas que el analista dijo que no van: los ceros y las de los conceptos marcados «no va». */
const aProposito = (s) => (s.celdasQueNoVan || 0) + (s.cerosQueNoVan || 0);

/** Lo que la planilla trae y no viaja al importador, en una frase. Vacío si entró todo. */
function quedoAfuera(s) {
  const n = (cant, uno, varios) => (cant > 0 ? `${cant} ${cant === 1 ? uno : varios}` : null);
  return enumerar([
    n(s.columnasAfuera, 'columna sin código', 'columnas sin código'),
    n(s.celdasAfuera,   'valor ilegible', 'valores ilegibles'),
    n(s.filasSinLegajo, 'fila sin legajo', 'filas sin legajo'),
    n(s.enDosRenglones, 'novedad para cargar en dos renglones', 'novedades para cargar en dos renglones'),
  ]);
}

/**
 * El puente de este control: qué entró al importador y qué quedó afuera, con
 * motivo. No es un cruce de dos totales —no hay una segunda fuente contra la
 * cual medir una diferencia— así que no cierra al centavo como el de Netos: son
 * tres conteos informativos que ya calculó `run()` (D-070).
 */
function novedadesImportadorBridge(results) {
  const s = results.summary;
  const motivos = [];
  if (s.celdasSinCodigo > 0) motivos.push(`${s.celdasSinCodigo} en columnas sin código`);
  if (s.celdasAfuera > 0)    motivos.push(`${s.celdasAfuera} con un valor que no se pudo leer`);
  if (s.filasSinLegajo > 0)  motivos.push(`${s.filasSinLegajo} en filas sin legajo`);
  if (s.enDosRenglones > 0)  motivos.push(`${s.enDosRenglones} para cargar en dos renglones`);
  const afueraTotal = s.celdasSinCodigo + s.celdasAfuera + s.filasSinLegajo + (s.enDosRenglones || 0);

  return {
    kind: 'counts',
    title: 'Qué entra al importador',
    steps: [
      { label: 'Novedades leídas en la planilla', amount: s.celdasLeidas, tone: 'ink' },
      ...(aProposito(s) > 0
        ? [{
            label: 'No van, a propósito', amount: aProposito(s), tone: 'ink',
            note: [
              s.cerosQueNoVan > 0 ? `${s.cerosQueNoVan} en cero` : '',
              s.celdasQueNoVan > 0 ? `${s.celdasQueNoVan} de conceptos que no van` : '',
            ].filter(Boolean).join(' · '),
          }]
        : []),
      ...(afueraTotal > 0
        ? [{ label: 'Quedan afuera', amount: afueraTotal, tone: 'warn', note: motivos.join(' · ') }]
        : []),
      { label: 'Entran al importador F2', amount: s.celdasEnF2, tone: 'accent' },
    ],
  };
}

// ── Pantalla de resultados ────────────────────────────────────────────────────

const MOTIVO_LABEL = {
  columna_sin_codigo:  'Columna sin código de concepto',
  valor_no_parseable:  'Valor que no se pudo leer',
  fila_sin_legajo:     'Fila con datos y sin legajo',
  en_dos_renglones:    'Para cargar en dos renglones',
};

const ARMADO_SIN_NOVEDADES = 'El importador ya armado que cargaste no trae ninguna novedad con código de concepto, así que no se comparó nada. '
  + 'Ponele los códigos en el Excel y volvé a subirlo.';

export function renderNovedadesImportadorResults(results, container) {
  if (results.error) {
    container.innerHTML = `<p class="text-muted" style="padding:var(--sp-4);">${esc(results.error)}</p>`;
    return;
  }

  const s = results.summary;
  container.innerHTML = '';

  renderResumenDetalle(container, {
    controlId: 'novedades_importador',
    resumen(panel) {
      const problemas = s.columnasAfuera + s.celdasAfuera + s.filasSinLegajo + (s.enDosRenglones || 0);
      const contraDif = results.contra
        ? results.contra.difiere.length + results.contra.soloGenerado.length + results.contra.soloArmado.length
        : 0;
      const armado = results.porUo ? `${importadores(results).length} importadores armados` : 'Importador armado';
      renderVerdict(panel, s.celdasEnF2 === 0 ? {
        tone: 'warn',
        title: `Ninguna novedad entró al importador: ${problemas} ${problemas === 1 ? 'cosa quedó' : 'cosas quedaron'} afuera.`,
        body: 'El archivo saldría vacío. Revisá abajo el motivo de cada una, y si es la planilla correcta.',
      } : {
        tone: !s.cuadraImporte || !s.cuadraCantidad ? 'error' : (problemas > 0 || contraDif > 0 || s.contraOtraUnidad > 0 || s.novedadesSumadas > 0 || s.legajosEnVarias > 0 || s.parecenPlata > 0 || results.armadoSinNovedades || results.armadoSinMirar?.length > 0) ? 'warn' : 'info',
        title: !s.cuadraImporte || !s.cuadraCantidad
          ? 'El importador no cuadra contra la planilla: no lo subas sin revisar.'
          : problemas > 0
            ? `${armado}, con ${problemas} ${problemas === 1 ? 'cosa que quedó' : 'cosas que quedaron'} afuera.`
            : contraDif > 0
              ? `${armado}, pero ${contraDif} novedad${contraDif === 1 ? '' : 'es'} no coincide${contraDif === 1 ? '' : 'n'} con ${results.porUo ? 'los que ya estaban armados' : 'el que ya estaba armado'}.`
              : s.contraOtraUnidad > 0
                ? `${armado}, pero ${s.contraOtraUnidad} legajo${s.contraOtraUnidad === 1 ? ' está en otra unidad' : 's están en otra unidad'} en el que ya estaba armado.`
              : s.novedadesSumadas > 0
                ? `${armado}, con ${s.novedadesSumadas} novedad${s.novedadesSumadas === 1 ? '' : 'es'} que ${s.novedadesSumadas === 1 ? 'suma' : 'suman'} dos columnas con el mismo código.`
                : s.parecenPlata > 0
                  ? `${armado}, con ${s.parecenPlata} concepto${s.parecenPlata === 1 ? ' que parece' : 's que parecen'} plata y viaja${s.parecenPlata === 1 ? '' : 'n'} como cantidad.`
                : s.legajosEnVarias > 0
                  ? `${armado}, con ${s.legajosEnVarias} legajo${s.legajosEnVarias === 1 ? '' : 's'} en más de una planilla.`
                : results.armadoSinNovedades
                  ? `${armado}, sin comparar contra el que ya estaba armado.`
                : results.armadoSinMirar?.length > 0
                  ? `${armado}, comparado sólo en parte contra el que ya estaba armado.`
            : `${armado}: ${s.legajos} legajo${s.legajos === 1 ? '' : 's'} y ${s.conceptos} concepto${s.conceptos === 1 ? '' : 's'}, ${aProposito(s) ? `con ${aProposito(s)} celda${aProposito(s) === 1 ? '' : 's'} afuera a propósito` : 'sin nada afuera'}.`,
        body: `${esc(uoTexto(results))} · ${s.celdasEnF2} novedad${s.celdasEnF2 === 1 ? '' : 'es'} entran al F2. `
          + (results.contra
            ? `Comparado contra el importador ya armado: ${contraDif} novedad${contraDif === 1 ? '' : 'es'} no coincide${contraDif === 1 ? '' : 'n'}. ${results.armadoSinMirar?.length ? `No se comparó ${esc(enumerar(results.armadoSinMirar))}. ` : ''}`
            : results.armadoSinNovedades ? `${ARMADO_SIN_NOVEDADES} ` : '')
          + 'Revisá abajo qué entra y qué quedó afuera antes de descargarlo.',
      });

      const acciones = document.createElement('div');
      acciones.style.cssText = 'padding:var(--sp-3);';
      if (results.porUo) {
        // Uno por renglón, con su unidad: a Axton se suben de a uno y el nombre solo no alcanza para no confundirlos.
        acciones.innerHTML = results.porUo.map((p, i) => `
          <div style="display:flex;flex-wrap:wrap;align-items:center;gap:var(--sp-2) var(--sp-3);padding:var(--sp-1) 0;">
            <button type="button" class="btn btn--primary btn--sm" style="white-space:normal;text-align:left;" data-f2-download="${i}"${p.celdasEnF2 ? '' : ' disabled'}>Descargar ${esc(p.unidad)}</button>
            <span class="text-muted" style="font-size:var(--text-sm);">${p.celdasEnF2
              ? `${p.filas.length} legajo${p.filas.length === 1 ? '' : 's'} · ${p.celdasEnF2} novedad${p.celdasEnF2 === 1 ? '' : 'es'} · ${p.uo.nro ? `unidad ${esc(p.uo.nro)}` : 'sin número de unidad'} · de ${esc(p.archivo)}`
              : `sin ninguna novedad para importar · ${esc(p.archivo)}`}</span>
          </div>`).join('');
      } else {
        acciones.innerHTML = `
        <button type="button" class="btn btn--primary" data-f2-download>Descargar importador F2 (.xlsx)</button>
        <span class="text-muted" style="font-size:var(--text-sm);margin-left:var(--sp-3);">${esc(f2FileName(results))}</span>
      `;
      }
      for (const btn of acciones.querySelectorAll('[data-f2-download]')) {
        btn.addEventListener('click', () => descargarF2(results.porUo ? results.porUo[Number(btn.dataset.f2Download)] : results));
      }
      panel.appendChild(acciones);

      renderTiles(panel, [
        { label: 'Legajos en el importador', value: s.legajos,
          sub: s.legajosConsolidados > 0 ? s.legajosConsolidados === 1 ? '1 venía repetido y se sumó' : `${s.legajosConsolidados} venían repetidos y se sumaron` : null },
        { label: 'Conceptos', value: s.conceptos,
          sub: s.conceptosDelCatalogo > 0 ? `${s.conceptosDelCatalogo} resuelto${s.conceptosDelCatalogo === 1 ? '' : 's'} con el catálogo del cliente` : null },
        { label: 'Novedades que entran', value: s.celdasEnF2, sub: `de ${s.celdasLeidas} leídas en ${results.porUo ? 'las planillas' : 'la planilla'}${aProposito(s) ? ` · ${aProposito(s)} no van a propósito` : ''}` },
        { label: 'Quedó afuera', value: problemas, sub: problemas > 0 ? 'con el motivo, abajo' : 'nada' },
        ...(results.contra ? [{
          label: 'Difiere del F2 armado',
          value: s.contraDifiere + s.contraSoloGenerado + s.contraSoloArmado,
          sub: `${s.contraDifiere} difieren · ${s.contraSoloGenerado} sólo en la planilla · ${s.contraSoloArmado} sólo en el armado`,
        }] : []),
      ]);

      if (results.afuera.length > 0) {
        renderIssues(panel, {
          heading: 'Qué quedó afuera del importador',
          items: results.afuera.map(a => ({
            who:  MOTIVO_LABEL[a.motivo] || a.motivo,
            sev:  ['columna_sin_codigo', 'en_dos_renglones'].includes(a.motivo) ? 'hi' : undefined,
            what: dondeTexto(a),
            why:  a.detalle,
          })),
        });
      }

      if (results.columnasSumadas?.length > 0) {
        renderIssues(panel, {
          heading: 'Dos columnas con el mismo código: van sumadas',
          items: results.columnasSumadas.map(c => ({
            who:  `${c.codigo}${c.rotulo ? ` — ${c.rotulo}` : ''}`,
            sev:  'hi',
            what: `columnas ${c.columnas.join(' y ')}: ${c.legajos.length} ${c.legajos.length === 1 ? 'legajo tiene' : 'legajos tienen'} las dos cargadas `
              + `(${c.legajos.slice(0, 8).join(', ')}${c.legajos.length > 8 ? ', …' : ''}) y al importador va una sola novedad con la suma`,
            why:  'si son dos novedades distintas o la misma cargada dos veces, corregí la planilla y volvé a ejecutar',
          })),
        });
      }

      if (results.parecenPlata?.length > 0) {
        renderIssues(panel, {
          heading: 'Parece plata y viaja como cantidad',
          items: results.parecenPlata.map(c => ({
            who:  `${c.codigo}${c.rotulo ? ` — ${c.rotulo}` : ''}`,
            sev:  'hi',
            what: `${c.celdas} celda${c.celdas === 1 ? ' trae un número' : 's traen números'} de ${CANTIDAD_RARA.toLocaleString('es-AR')} o más, sin el signo pesos`,
            why:  'Axton lo tomaría como cantidad de horas o de días. Decí en el Paso 2 si es un importe, una cantidad o si no va al importador',
          })),
        });
      }

      if (results.legajosEnVarias?.length > 0) {
        renderIssues(panel, {
          heading: 'Legajos en más de una planilla',
          items: results.legajosEnVarias.map(l => ({
            who:  `Legajo ${l.legajo}${l.nombre ? ` — ${l.nombre}` : ''}`,
            sev:  'hi',
            what: `está en ${l.archivos.join(' y ')}: sus novedades salen en los dos importadores`,
            why:  'si cambió de unidad en el mes, está bien; si es la misma novedad cargada dos veces, Axton la liquidaría dos veces',
          })),
        });
      }

      if (results.contra) {
        const casos = [
          ...(results.contra.otraUnidad || []).map(x => ({
            who:  `Legajo ${x.legajo}${x.nombre ? ` — ${x.nombre}` : ''}`,
            sev:  'hi',
            what: `en el importador armado está en ${x.armado}, y en la planilla no`,
            why:  'cada unidad se sube con su importador: fijate en cuál va',
          })),
          ...results.contra.soloGenerado.map(x => ({
            who:  `Legajo ${x.legajo}${x.nombre ? ` — ${x.nombre}` : ''}`,
            sev:  'hi',
            what: `el concepto ${x.codigo} está en la planilla del cliente y NO en el importador armado`,
            why:  'si es una baja o una novedad dada de baja a mano, dejá constancia; si no, falta en el importador',
          })),
          ...results.contra.soloArmado.map(x => ({
            who:  `Legajo ${x.legajo}`,
            what: `el concepto ${x.codigo} está en el importador armado y NO en la planilla del cliente`,
            why:  'lo agregó el analista a mano, o la planilla que subiste no es la que se usó',
          })),
          ...results.contra.difiere.map(x => ({
            who:  `Legajo ${x.legajo}${x.nombre ? ` — ${x.nombre}` : ''}`,
            what: `el concepto ${x.codigo} no coincide: cantidad ${fmtNum(x.cantidadGenerada)} vs ${fmtNum(x.cantidadArmada)}, `
              + `importe ${fmtNum(x.importeGenerado)} vs ${fmtNum(x.importeArmado)}`,
            why:  'el primer número es el que arma la app desde la planilla; el segundo, el del importador armado',
          })),
        ];
        if (casos.length > 0) {
          renderIssues(panel, { heading: 'Contra el importador ya armado', items: casos });
        }
      }

      const noVan = results.conceptosQueNoVan || [];
      if (results.columnasExcluidas.length > 0 || noVan.length > 0 || s.cerosQueNoVan > 0) {
        renderIssues(panel, {
          heading: 'Dejado afuera a propósito',
          items: [
          ...(s.cerosQueNoVan > 0 ? [{
            who: 'Celdas en cero', what: `${s.cerosQueNoVan} no viajan al importador`,
            why: 'dijiste en el Paso 2 que en esta planilla un cero no es una novedad',
          }] : []),
          ...noVan.map(c => ({
            who:  `${c.codigo}${c.rotulo ? ` — ${c.rotulo}` : ''}`,
            what: `${c.celdas + (c.ilegibles || 0)} celda${c.celdas + (c.ilegibles || 0) === 1 ? ' cargada, no viaja' : 's cargadas, no viajan'} al importador`
              + (c.ilegibles ? ` (${c.ilegibles} no ${c.ilegibles === 1 ? 'es' : 'son'} un número)` : ''),
            why:  'lo marcaste como "no va" en el Paso 2',
          })),
          ...results.columnasExcluidas.map(c => ({
            who:  `Columna ${c.letra} — ${c.rotulo || '(sin rótulo)'}${c.archivo ? ` (${c.archivo})` : ''}`,
            what: `${c.celdas} celda${c.celdas === 1 ? '' : 's'} cargada${c.celdas === 1 ? '' : 's'}, no viajan al importador`,
            why:  'la marcaste como "no va al importador" en el Paso 2',
          }))],
        });
      }

      renderChecks(panel, {
        heading: 'Chequeos del armado',
        items: chequeosDelArmado(results),
      });

      if (s.conceptosSinCarga > 0) {
        renderIssues(panel, {
          heading: 'Conceptos que este mes no se liquidaron',
          items: results.conceptosSinCarga.map(c => ({
            who:  `${c.codigo}${c.rotulo ? ` — ${c.rotulo}` : ''}`,
            what: s.cerosQueNoVan > 0 ? 'tiene columna en la planilla y ninguna celda distinta de cero' : 'tiene columna en la planilla y ninguna celda cargada',
            why:  'no entra al importador — que un concepto no exista en un período es un resultado válido (D-036)',
          })),
        });
      }

      if (results.avisos.length > 0) {
        renderIssues(panel, {
          heading: 'Avisos de la lectura de la planilla',
          items: results.avisos.map(a => ({ who: 'Lectura de la planilla', what: a })),
        });
      }
    },
    conDiferencias: (results.summary.legajosParaRevisar ?? 0) > 0 || results.summary.parecenPlata > 0,
    planilla(panel) { renderDetalle(panel, results); },
  });
}

// ── Solapa Planilla ───────────────────────────────────────────────────────────
//
// Cuatro vistas, cada una con la barra estándar completa: los cinco chips de
// estado, el buscador, "Marcas ▾", el KPI y el ⬇ Exportar ▾ último (§3). Antes
// eran un desplegable "Vista" con las cuatro y una sola barra compartida, que
// dejaba los filtros diciendo cosas distintas según la vista activa.
//
// El estado de cada fila lo decide **el cotejo contra el importador ya armado**,
// que es lo único que este control controla: sin ese archivo no se comparó nada
// y las filas salen en "Sin comparar" (D-073), aunque el F2 se haya generado.

/** Los legajos que hay que mirar antes de subir el importador. */
function legajosMarcados(results) {
  return {
    conAfuera:  new Set(results.legajosConAfuera || []),
    conDifF2:   new Set(results.contra?.legajosConDif || []),
  };
}

/** El chip "Dentro del margen" no aplica: acá se coteja celda a celda. */
const SIN_MARGEN = 'las novedades se cotejan una a una contra el importador armado, no contra un umbral';
const SIN_ARMADO = 'no hay un importador ya armado con novedades, así que no se cotejó nada';

function renderDetalle(container, results) {
  if (results.filas.length === 0) {
    container.innerHTML = `<p class="text-muted" style="padding:var(--sp-4);">Acá vas a ver el resultado de este control. Esta corrida no trajo ninguna fila para comparar: revisá los archivos y volvé a ejecutarlo.</p>`;
    return;
  }

  const nContra = results.contra
    ? results.contra.difiere.length + results.contra.soloGenerado.length + results.contra.soloArmado.length
    : 0;

  initTabs(container, {
    tabs: [
      { id: 'f2',      label: 'Lo que entra al importador', render: (p) => vistaF2(p, results) },
      { id: 'totales', label: 'Totales por concepto',       render: (p) => vistaTotales(p, results) },
      { id: 'afuera',  label: `Quedó afuera (${results.afuera.length})`, render: (p) => vistaAfuera(p, results) },
      ...(results.contra
        ? [{ id: 'contra', label: `Contra el F2 armado (${nContra})`, render: (p) => vistaContra(p, results) }]
        : []),
    ],
  });
}

/** Los tres del estándar, iguales en las cuatro vistas: el archivo es uno solo. */
function mountExportMenu(exportEl, results) {
  const csvHeaders = [...(results.porUo ? ['Unidad'] : []), 'Legajo', 'Apellido y Nombres', ...results.conceptos.map(c => c.codigo)];
  const csvRows = () => results.filas.map(f => [
    ...(results.porUo ? [unidadesDe(results, f)] : []),
    f.legajo, f.nombre,
    ...results.conceptos.map(c => {
      const v = f.valores.get(c.codigo);
      if (v?.partes) return textoF2(v);
      const celda = v ? celdaF2(v) : null;
      return celda === null ? '' : String(celda);
    }),
  ]);
  renderExportMenu(exportEl, {
    onExcel: () => descargarTodos(results),
    onCsv:   () => downloadCsv(csvHeaders, csvRows(), results.porUo
      ? `F2_Consolidada_TODAS_${periodSuffix(results.period)}.csv` : f2FileName(results).replace(/\.xlsx$/, '.csv')),
    onCopy:  () => copyRowsToClipboard(csvHeaders, csvRows()),
  });
}

// ── Vista 1 — lo que entra al importador (una fila por legajo) ───────────────

function vistaF2(panel, results) {
  const { conAfuera, conDifF2 } = legajosMarcados(results);

  const columns = [
    { key: 'legajo', label: 'Legajo',             band: 'Identificación' },
    { key: 'nombre', label: 'Apellido y Nombres', band: 'Identificación' },
    ...(results.porUo ? [{ key: 'unidad', label: 'Unidad', band: 'Identificación', cell: f => esc(unidadesDe(results, f)) }] : []),
    ...results.conceptos.map(c => ({
      key: `c_${c.codigo}`, label: c.codigo, sub: c.rotulo || null,
      band: 'Novedades que viajan al F2', num: true, total: false,
      cell: (f) => {
        const v = f.valores.get(c.codigo);
        if (v?.partes) return esc(textoF2(v));
        const celda = v ? celdaF2(v) : null;
        return celda === null ? '' : esc(String(celda));
      },
    })),
  ];

  renderPlanillaPanel(panel, {
    rows: results.filas,
    columns,
    unitLabel: 'legajos',
    estadoDe: (f) => (conAfuera.has(f.clave) || conDifF2.has(f.clave)
      ? 'conDif'
      : (results.contra ? 'centavo' : 'sinComparar')),
    noAplica: results.contra
      ? { margen: SIN_MARGEN }
      : { margen: SIN_ARMADO, centavo: SIN_ARMADO },
    marcas: [
      { value: 'afuera', label: 'Tiene algo que quedó afuera', match: f => conAfuera.has(f.clave) },
      ...(results.porUo || []).map((p, i) => ({
        value: `uo${i}`, label: p.unidad, match: f => f.planillas.includes(i),
      })),
      ...(results.summary.novedadesSumadas > 0
        ? [{ value: 'sumada', label: 'Suma dos columnas con el mismo código',
             match: f => [...f.valores.values()].some(v => v.deVariasColumnas) }]
        : []),
      ...(results.contra
        ? [{ value: 'contra', label: 'Difiere del F2 armado', match: f => conDifF2.has(f.clave) }]
        : []),
    ],
    getLabel: f => `${f.legajo} — ${f.nombre}`,
    searchLabel: 'Buscar legajo o nombre',
    // La celda del F2 es `cantidad$importe`, no un importe: no hay nada que
    // totalizar sin inventar un número. Los totales están en la vista de al lado.
    totals: false,
    onExport: (exportEl) => mountExportMenu(exportEl, results),
    emptyText: 'Ningún legajo quedó con los filtros puestos.',
    footnote: (shown) => `Mostrando ${shown.length} de ${results.filas.length} legajos. `
      + 'Cada celda sale al importador tal como se ve acá — el formato «cantidad$importe» es el que '
      + 'espera Axton. Una celda vacía no viaja: no es un cero. Los totales están en «Totales por concepto».',
  });
}

// ── Vista 2 — totales por concepto ──────────────────────────────────────────

function vistaTotales(panel, results) {
  const conDifPorConcepto = new Set([
    ...(results.contra?.difiere || []).map(x => x.codigo),
    ...(results.contra?.soloGenerado || []).map(x => x.codigo),
    ...(results.contra?.soloArmado || []).map(x => x.codigo),
  ]);

  const columns = [
    { key: 'codigo', label: 'Código',            band: 'Identificación' },
    { key: 'rotulo', label: 'Concepto (criollo)', band: 'Identificación',
      cell: c => esc(c.rotulo || '—') },
    { key: 'origen', label: 'De dónde sale el código', band: 'Identificación', close: true,
      cell: c => esc(c.origen === 'catalogo' ? 'lo confirmaste en el Paso 2' : 'lo trae la planilla') },
    // "En cuántos legajos aparece" no se suma entre conceptos: sumarlo daría la
    // cantidad de novedades, que es otra cosa. El total de legajos del
    // importador está en el pie.
    { key: 'legajos',       label: 'Legajos',  sub: 'en cuántos aparece', num: true, band: 'Totales', total: false },
    { key: 'cantidadTotal', label: 'Cantidad', sub: 'suma del concepto',  num: true, band: 'Totales' },
    { key: 'importeTotal',  label: 'Importe',  sub: 'suma del concepto',  num: true, band: 'Totales', close: true },
  ];

  renderPlanillaPanel(panel, {
    rows: results.conceptos,
    columns,
    unitLabel: 'conceptos',
    estadoDe: (c) => (!results.contra ? 'sinComparar'
      : conDifPorConcepto.has(c.codigo) ? 'conDif' : 'centavo'),
    noAplica: results.contra
      ? { margen: SIN_MARGEN }
      : { margen: SIN_ARMADO, conDif: SIN_ARMADO, centavo: SIN_ARMADO },
    getLabel: c => `${c.codigo} — ${c.rotulo || ''}`,
    searchLabel: 'Buscar concepto',
    searchPlaceholder: 'Código o nombre del concepto…',
    stickyCols: 1,
    onExport: (exportEl) => mountExportMenu(exportEl, results),
    emptyText: 'Ningún concepto quedó con los filtros puestos.',
    footnote: (shown) => `Mostrando ${shown.length} de ${results.conceptos.length} conceptos, `
      + `sobre ${results.summary.legajos} legajo${results.summary.legajos === 1 ? '' : 's'} del importador.`,
  });
}

// ── Vista 3 — lo que quedó afuera ───────────────────────────────────────────

function vistaAfuera(panel, results) {
  const columns = [
    { key: 'motivo', label: 'Motivo', band: 'Qué pasó',
      cell: a => esc(MOTIVO_LABEL[a.motivo] || a.motivo) },
    { key: 'donde',  label: 'Dónde',  band: 'Qué pasó', cell: a => esc(dondeTexto(a)) },
    { key: 'legajo', label: 'Legajo', band: 'Qué pasó', cell: a => esc(a.legajo || '—') },
    { key: 'texto',  label: 'Valor',  band: 'Qué pasó', cell: a => esc(a.texto ?? '—') },
    { key: 'detalle', label: 'Por qué', band: 'Qué pasó', close: true, cell: a => esc(a.detalle) },
  ];

  renderPlanillaPanel(panel, {
    rows: results.afuera,
    columns,
    unitLabel: 'casos',
    // Todo lo que está acá quedó afuera del importador: no hay grados. El chip
    // lo dice sin adornos en vez de fingir que algo de esto está cerrado.
    estadoDe: () => 'conDif',
    noAplica: {
      margen:      'lo que queda afuera del importador no se mide contra un umbral',
      centavo:     'lo que queda afuera del importador no se mide contra un umbral',
      sinComparar: 'todo lo de esta lista se leyó: lo que no se pudo leer es justo el motivo',
    },
    marcas: [...new Set(results.afuera.map(a => a.motivo))].map(m => ({
      value: m, label: MOTIVO_LABEL[m] || m, match: a => a.motivo === m,
    })),
    getLabel: a => `${MOTIVO_LABEL[a.motivo] || a.motivo} — ${dondeTexto(a)}`,
    searchLabel: 'Buscar motivo o columna',
    searchPlaceholder: 'Motivo, columna o legajo…',
    stickyCols: 1,
    totals: false,
    onExport: (exportEl) => mountExportMenu(exportEl, results),
    emptyText: 'No quedó nada afuera: todo lo que trae la planilla entró al importador.',
    footnote: (shown) => `Mostrando ${shown.length} de ${results.afuera.length} caso${results.afuera.length === 1 ? '' : 's'}. `
      + 'Nada de esto viaja al importador.',
  });
}

// ── Vista 4 — contra el importador ya armado ────────────────────────────────

function vistaContra(panel, results) {
  const filas = [
    ...results.contra.soloGenerado.map(x => ({
      ...x, origen: 'solo_generado',
      cantidadGenerada: x.cantidad, importeGenerado: x.importe,
      cantidadArmada: null, importeArmada: null,
    })),
    ...results.contra.soloArmado.map(x => ({
      ...x, origen: 'solo_armado',
      cantidadGenerada: null, importeGenerado: null,
      cantidadArmada: x.cantidad, importeArmada: x.importe,
    })),
    ...results.contra.difiere.map(x => ({
      ...x, origen: 'difiere',
      cantidadArmada: x.cantidadArmada, importeArmada: x.importeArmado,
    })),
  ];

  const dif = (a, b) => (a === null || a === undefined || b === null || b === undefined ? null : a - b);
  for (const f of filas) {
    f.difCantidad = dif(f.cantidadGenerada, f.cantidadArmada);
    f.difImporte  = dif(f.importeGenerado, f.importeArmada);
  }
  const maxCant = filas.reduce((m, f) => Math.max(m, Math.abs(f.difCantidad ?? 0)), 0);
  const maxImp  = filas.reduce((m, f) => Math.max(m, Math.abs(f.difImporte ?? 0)), 0);

  const columns = [
    { key: 'legajo', label: 'Legajo',   band: 'Identificación' },
    { key: 'codigo', label: 'Concepto', sub: 'código del importador', band: 'Identificación' },

    { key: 'cantidadGenerada', label: 'Cantidad', sub: 'lo que arma la app', num: true, band: 'Generado' },
    { key: 'importeGenerado',  label: 'Importe',  sub: 'lo que arma la app', num: true, band: 'Generado', close: true },

    { key: 'cantidadArmada', label: 'Cantidad', sub: 'el F2 que ya estaba', num: true, band: 'Importador armado' },
    { key: 'importeArmada',  label: 'Importe',  sub: 'el F2 que ya estaba', num: true, band: 'Importador armado', close: true },

    { key: 'difCantidad', label: 'Δ cantidad', sub: 'generado − armado', num: true, band: 'Diferencia', mag: true,
      cell: f => diffBadgeHtml(f.difCantidad, { max: maxCant, eps: 0, absentLabel: 'falta de un lado' }) },
    { key: 'difImporte', label: 'Δ importe', sub: 'generado − armado', num: true, band: 'Diferencia', close: true, mag: true,
      cell: f => diffBadgeHtml(f.difImporte, { max: maxImp, eps: 0, absentLabel: 'falta de un lado' }) },
  ];

  renderPlanillaPanel(panel, {
    rows: filas,
    columns,
    unitLabel: 'novedades',
    // Que una novedad esté de un solo lado NO es una diferencia de importe: es
    // que falta de un lado, y eso es "sin comparar" (D-073).
    estadoDe: (f) => (f.origen === 'difiere' ? 'conDif' : 'sinComparar'),
    noAplica: { margen: SIN_MARGEN, centavo: 'esta lista es sólo lo que NO coincide: lo que coincide no se lista' },
    marcas: [
      { value: 'solo_generado', label: 'Sólo en la planilla del cliente', match: f => f.origen === 'solo_generado' },
      { value: 'solo_armado',   label: 'Sólo en el importador armado',    match: f => f.origen === 'solo_armado' },
    ],
    getLabel: f => `${f.legajo} — ${f.codigo}`,
    searchLabel: 'Buscar legajo o concepto',
    searchPlaceholder: 'Legajo o código de concepto…',
    onExport: (exportEl) => mountExportMenu(exportEl, results),
    emptyText: 'El importador generado coincide con el que ya estaba armado, novedad por novedad.',
    footnote: (shown) => `Mostrando ${shown.length} de ${filas.length} novedad${filas.length === 1 ? '' : 'es'} que no coinciden. `
      + `«—» es que ese lado no trae la novedad: no es un cero. Las ${results.contra.coincide.length} `
      + 'novedades que coinciden no se listan.',
  });
}

// ── Helpers de texto ──────────────────────────────────────────────────────────

function dondeTexto(a) {
  const partes = [];
  if (a.letraCol) partes.push(`columna ${a.letraCol}${a.rotulo ? ` "${a.rotulo}"` : ''}${a.codigo ? ` (${a.codigo})` : ''}`);
  if (a.fila)     partes.push(`fila ${a.fila}`);
  if (a.archivo)  partes.push(`de ${a.archivo}`);
  return partes.length ? partes.join(', ') : '—';
}

/** La unidad (o las unidades) de un legajo, cuando la corrida junta varias planillas. */
function unidadesDe(results, f) {
  return f.planillas.map(i => results.porUo[i].unidad).join(' y ');
}

function uoTexto(results) {
  const { nro, nombre, origen } = results.uo;
  if (results.porUo) {
    const sin = results.porUo.filter(p => p.uo.origen === 'sin_declarar').map(p => p.archivo);
    return sin.length ? `no la trae ${enumerar(sin)}` : `${results.porUo.length} unidades organizativas, una por planilla`;
  }
  if (origen === 'sin_declarar') return 'sin unidad organizativa declarada';
  const quien = origen === 'analista' ? 'la cargaste en el Paso 2' : 'la trae la planilla';
  return `${[nro, nombre].filter(Boolean).join(' — ')} (${quien})`;
}

function fmtNum(v) {
  return v === null || v === undefined
    ? '—'
    : Number(v).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Los chequeos que se muestran al pie del resumen. Exportada para `tests/novedadesImportadorControl.test.js`. */
export function chequeosDelArmado(results) {
  const s = results.summary;
  return [
    { label: 'Los importes del F2 suman lo mismo que la planilla', ok: s.cuadraImporte,
      detail: s.cuadraImporte ? null : `planilla ${fmtNum(s.importeLeido)} · F2 ${fmtNum(s.importeTotal)}` },
    { label: 'Las cantidades del F2 suman lo mismo que la planilla', ok: s.cuadraCantidad,
      detail: s.cuadraCantidad ? null : `planilla ${fmtNum(s.cantidadLeida)} · F2 ${fmtNum(s.cantidadTotal === null ? null : s.cantidadTotal - (s.cantidadPuesta || 0))}` },
    { label: 'Todas las columnas con datos tienen concepto', ok: s.columnasAfuera === 0,
      detail: s.columnasAfuera === 0 ? null : `${s.columnasAfuera} sin código (${s.celdasSinCodigo} celdas)` },
    // Una corrida guardada antes de que esto se mirara no trae el dato: no se da por bueno lo que no se controló.
    ...(s.novedadesSumadas === undefined ? [] : [{
      label: 'Ninguna novedad suma dos columnas con el mismo código', ok: s.novedadesSumadas === 0,
      detail: s.novedadesSumadas > 0 ? `${s.novedadesSumadas} sumada${s.novedadesSumadas === 1 ? '' : 's'}, están listadas arriba` : null,
    }]),
    { label: 'La unidad organizativa está declarada', ok: results.uo.origen !== 'sin_declarar',
      detail: results.uo.origen === 'sin_declarar' && !results.porUo ? 'cargala en el Paso 2' : uoTexto(results) },
    ...(results.porUo ? [{
      label: 'Ningún legajo está en más de una planilla', ok: s.legajosEnVarias === 0,
      detail: s.legajosEnVarias > 0 ? `${s.legajosEnVarias}, están listados arriba` : null,
    }] : []),
    ...(results.contra ? [{
      label: 'Coincide con el importador ya armado',
      ok: results.contra.difiere.length === 0 && results.contra.soloGenerado.length === 0
          && results.contra.soloArmado.length === 0 && !results.contra.otraUnidad?.length && !results.armadoSinMirar?.length,
      detail: `${results.contra.coincide.length} novedades coinciden${results.armadoSinMirar?.length ? `; no se comparó ${enumerar(results.armadoSinMirar)}` : ''}`,
    }] : results.armadoSinNovedades ? [{
      label: 'Comparado contra el importador ya armado', ok: false, detail: ARMADO_SIN_NOVEDADES,
    }] : [{
      label: 'Comparado contra el importador ya armado',
      ok: true,
      detail: 'no cargaste ninguno: el control generó el importador y no comparó nada',
    }]),
  ];
}
