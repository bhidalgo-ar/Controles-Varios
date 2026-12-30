// fileTypes.js — La ficha de cada tipo de archivo que la app sabe leer.
//
// **Un tipo de archivo nuevo se agrega acá y en ningún otro lado.** Antes de
// este módulo, agregar uno tocaba ~12 puntos repartidos entre `fileUpload.js` y
// `controlsWizard.js` sin ningún guard entre ellos: el import del parser, una
// entrada en `FIELD_DEFS`, un `case` del `switch` de parseo, una entrada en el
// mapa de etiquetas, una rama del detector de encabezados, una rama de la línea
// de metadata… Olvidarse de una no rompe nada visible — el archivo sube igual y
// algo queda mal en silencio (el síntoma clásico: no muestra "N registros").
// Ver `specs/fase-4-registro-declarativo.md`.
//
// Cada entrada declara:
//   label          {string}    lo que ve el analista en la zona de drop
//   fields         {Array}     columnas a mapear — `[]` si el formato es fijo.
//                              El `required` de acá es el flag legado que
//                              `blocksProgress()` usa como piso (D-041/D-045).
//   parse          {function}  (arrayBuffer, mapping) → { parsedRows, parseMetadata, … }
//   detectHeaders  {function}  (arrayBuffer) → { headers, preview }
//   autoDetect     {function}  (headers, catalogRows) → mapping propuesto, o
//                              `null` si este tipo no tiene auto-detección.
//                              **Se declara siempre, aunque sea `null`**: sin
//                              eso queda `undefined`, indistinguible de haberlo
//                              olvidado, y el analista mapea a mano un archivo
//                              que la app sabía leer sola
//   dudosas        {function}  (headers, mapping, catalogRows) → claves que la
//                              auto-detección resolvió por parecido y no por
//                              nombre: el Paso 2 las muestra en vez de darlas
//                              por buenas. Sin declarar = `autoDetect` sólo
//                              acepta títulos exactos (D-165)
//   meta           {function}  (parseMetadata) → HTML de la línea "N registros"
//   nameMapping    {boolean}   muestra el selector especial de apellido/nombre
//                              (una columna vs. dos) — sólo formatos con una
//                              fila por empleado
//   fixedFormat    {boolean}   se parsea derecho, sin formulario de mapeo
//   flow           {string}    cómo se sube: 'single' (default, un archivo por
//                              slot), 'multi' (N archivos que se concatenan) o
//                              'multi-periodo' (N archivos, cada uno con su mes).
//                              Un slot del registry puede pedir otro flujo para
//                              ese control solo (`additionalFiles[].flow`, D-109)
//   multiCopy      {object}    textos de la casilla cuando se sube con
//                              `flow: 'multi'` (ver `multiCopyFor`)
//   merge          {function}  (entries) → { parsedRows, parseMetadata }: cómo
//                              se juntan los archivos de una casilla multi.
//                              Sin declarar, `mergeParsedFiles` (concatena y
//                              avisa filas idénticas entre archivos)
//   dropLabel      {string}    override del texto de la zona de drop cuando
//                              tiene que divergir de `label` — hoy ninguna
//                              ficha lo usa (D-050 unificó la de Acumuladores)
//   dropHint       {string}    aclaración extra en la zona de drop
//   siglas         {string[]}  cómo se reconoce este archivo por su nombre —
//                              **semilla, no identidad** (mismo criterio que
//                              TAB_CODE_SEEDS, D-035): si el nombre no trae
//                              ninguna, la zona de drop AVISA y ofrece "Usarlo
//                              igual", nunca bloquea (D-036/D-055). Una ficha sin
//                              `siglas` no se chequea nunca — preferimos no
//                              avisar a avisar de más, porque un aviso que
//                              salta siempre se ignora a la tercera vez
//   siglasDebiles  {string[]}  de las `siglas`, las que son una palabra común
//                              («Centro de Costo x Empleado» no es el Costo
//                              Total): evitan el aviso, pero no alcanzan para
//                              mandar el archivo solo a su casillero (D-165)
//   siglasAjenas   {string[]}  palabras que, junto con la sigla, dicen que es OTRO
//                              reporte («Rendimiento por empleado» no es el de
//                              centros de costo): el archivo se pregunta (D-165)
//   reporte        {string}    dos fichas con el mismo valor leen el MISMO archivo del
//                              mes, cada una con su lector: si los dos controles
//                              están elegidos, va a los dos lugares sin preguntar (D-165)
//   aliasOf        {string}    comparte la ficha de otro tipo (ver tab_prev_file)
//   anteriorDe     {string}    es ese mismo archivo, del mes o la quincena de antes
//   aceptaDeLaApp  {boolean}   acá va justamente un archivo que armó la app: no se pregunta por eso (D-184)
//   extensions     {string[]}  qué archivos acepta la zona de drop, en minúscula y
//                              con el punto (`['.csv']`). Sin declarar,
//                              `['.xlsx', '.xls']`: es el caso de todas las fichas
//                              menos una. Es la que decide el `accept` del selector,
//                              qué archivo se rechaza al soltarlo y cómo se nombra
//                              el formato en los textos ("no es un Excel (.xlsx)"
//                              / "no es un archivo .csv"). Un formato que no es
//                              Excel declara esto y su propio `parse` — no pasa
//                              por `leerLibro()`, que es sólo para Excel (D-120).
//
// El Tabulado declara además `extraFieldGroups` y `conceptCodeToKey`: las
// columnas que se piden en el Paso 2 (no al subir el archivo) y sólo cuando
// algún control seleccionado las necesita. Ver el comentario en su ficha.
//
// **`fixedFormat` NO se deriva de `fields: []`, y es a propósito.**
// `acreditaciones_file` no declara ninguna columna a mapear y aun así pasa por
// la pantalla de confirmación (vista previa + "Confirmar y procesar"), porque el
// analista tiene que ver que subió el archivo correcto antes de procesarlo.
// Derivarlo le sacaría esa pantalla sin que nadie lo pidiera.
// En el Paso 2 esa pantalla se saltea si el nombre del archivo ya dice qué es
// (D-165): las primeras filas se ven igual desplegando el renglón.

import { leerLibro } from '../utils/leerExcel.js';
import { detectHeaders as detectHeadersXlsx, parseNominaMaestra } from '../parsers/nominaMaestra.js';
import { parseResumenLargo } from '../parsers/resumenLargoExcel.js';
import { parseResumenTabulado } from '../parsers/resumenTabuladoHorizontalExcel.js';
import { parseTabuladoControl, detectHeaders as detectHeadersTabulado, autoDetectTabMapping, dudosasTabulado } from '../parsers/tabuladoControl.js';
import { parseCatEmpleados, autoDetectCatMapping } from '../parsers/catEmpleados.js';
import { parseBrutos, autoDetectBrutosMapping, dudosasBrutos } from '../parsers/brutosParser.js';
import { parseGsPers, autoDetectGsPersMapping, dudosasGsPers } from '../parsers/gsPersParser.js';
import { parseNr, autoDetectNrMapping, dudosasNr } from '../parsers/nrParser.js';
import { parseRendimiento, autoDetectRendimientoMapping, detectHeadersRendimiento, dudosasRendimiento } from '../parsers/rendimientoParser.js';
import { parseCostoTotal, autoDetectCostoTotalMapping, detectHeadersCostoTotal, dudosasCostoTotal } from '../parsers/costoTotalParser.js';
import { parseConta, mergeContaFiles } from '../parsers/contaExcel.js';
import { parseContaNeteo, detectHeaders as detectHeadersContaNeteo } from '../parsers/contaNeteoParser.js';
import { parseAcreditaciones } from '../parsers/acreditacionesParser.js';
import { parseAcumuladores, detectHeaders as detectHeadersAcumuladores } from '../parsers/acumuladoresParser.js';
import {
  parseFinadietAsiento,
  detectHeaders as detectHeadersFinadietAsiento,
  autoDetectFinadietAsientoMapping,
} from '../parsers/finadietAsientoParser.js';
import { parseCcXEmpleado } from '../parsers/ccXEmpleadoExcel.js';
import { parseConceptCatalog } from '../parsers/conceptCatalog.js';
import { parseTabAxton, detectHeaders as detectHeadersTabAxton } from '../parsers/tabAxtonParser.js';
import { readTabAxton } from '../parsers/tabAxtonReader.js';
import {
  parseGtnGsma,
  detectHeadersGtnGsma,
  readTabuladoAxtonGtn,
  detectHeadersTabuladoAxtonGtn,
} from '../parsers/gtnGsmaParser.js';
import { parseVariacAxton, detectHeaders as detectHeadersVariacAxton } from '../parsers/popVariacParser.js';
import {
  parseExpNov,
  mergeExpNov,
  detectHeaders as detectHeadersExpNov,
} from '../parsers/expNovParser.js';
import {
  parseTotalesConcepto,
  parseTotalesConceptoAsiento,
  readTotalesConcepto,
  detectHeaders as detectHeadersTotalesConcepto,
  detectHeadersCruce as detectHeadersTotalesConceptoCruce,
} from '../parsers/totalesConceptoParser.js';
import {
  parseCuentasRedefinicion,
  detectHeaders as detectHeadersCuentasRedefinicion,
} from '../parsers/cuentasRedefinicionParser.js';
import {
  parseVacaciones,
  detectHeadersVacaciones,
  parseLiquidacionesVac,
  detectHeadersLiquidaciones,
} from '../parsers/saldoVacacionesParser.js';
import {
  parseEscalaComercio,
  detectHeaders as detectHeadersEscalaComercio,
} from '../parsers/escalaComercioParser.js';
import { parseReporteOxbow, detectHeadersReporteOxbow } from '../parsers/reporteOxbowParser.js';

// ── Líneas de metadata ───────────────────────────────────────────────────────
// Lo que se muestra al lado del nombre del archivo una vez cargado. Son tres
// moldes: la mayoría informa filas, los formatos por empleado informan legajos y
// conceptos, y dos tienen su propio detalle.

const metaRegistros = (m) => `${m?.totalRows ?? 0} registros`;

// Las líneas de metadata son HTML: lo que salga de un archivo de cliente se
// escapa antes de entrar (el período del Tabulado de Axton es texto libre del
// export).
const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const metaLegajosConceptos = (m) =>
  `${m?.uniqueLegajos ?? 0} legajos · ${m?.detectedConcepts?.length ?? 0} conceptos`;

const metaCatEmpleados = (m) => {
  const filtradas = m?.filtradas ?? 0;
  const bajas = m?.inactivos ?? 0;
  return `${(m?.activos ?? 0) + bajas} filas con legajo`
    + (bajas > 0 ? ` (${bajas} con fecha de baja)` : '') + `, de ${m?.total ?? 0}`
    + (filtradas > 0 ? ` &nbsp;·&nbsp; <span class="badge badge--warning">${filtradas} sumatorias excluidas</span>` : '');
};

// El Tabulado de Axton informa además el período que leyó del propio archivo: es
// lo que le permite al analista ver que no subió dos veces la misma quincena
// antes de ejecutar (los dos archivos se llaman casi igual).
const metaTabAxton = (m) =>
  `${m?.totalRows ?? 0} registros · ${m?.uniqueLegajos ?? 0} legajos`
  + ` &nbsp;·&nbsp; ${m?.periodo ? esc(m.periodo) : '<span class="badge badge--warning">período no detectado</span>'}`;

// El Tabulado leído con el lector tolerante (D-072) informa además cuántos
// conceptos reconoció y, sobre todo, **si trae cantidades**: sin ellas, la mitad
// del cruce de Novedades vs Liquidación sale "no comparable", y eso se tiene que
// ver antes de ejecutar y no después.
const metaTabAxtonCruce = (m) =>
  `${m?.totalRows ?? 0} liquidaciones · ${m?.uniqueLegajos ?? 0} legajos · ${m?.conceptos?.length ?? 0} conceptos`
  + ` &nbsp;·&nbsp; ${m?.periodo ? esc(m.periodo) : '<span class="badge badge--warning">período no detectado</span>'}`
  + (m?.cantidadesDisponibles === false
    ? ' &nbsp;·&nbsp; <span class="badge badge--warning">sólo importes, sin cantidades</span>' : '');

// El Tabulado de Axton del GTN de GSMA: período, liquidaciones, legajos y
// conceptos. Sin el aviso de "sólo importes": el GTN arma importes y nunca
// cantidades, así que para este control no es una falta.
const metaTabAxtonGtn = (m) =>
  `${m?.periodo ? `Período ${esc(m.periodo.split('-').reverse().join('/'))}` : '<span class="badge badge--warning">período no detectado</span>'}`
  + ` &nbsp;·&nbsp; ${m?.totalRows ?? 0} liquidaciones · ${m?.uniqueLegajos ?? 0} legajos · ${m?.conceptos?.length ?? 0} conceptos`;

// El GTN del mes anterior: de qué mes es (la fecha de la fila 2), cuántos
// empleados trae y si es el de Meta4 o el que generó la app.
const metaGtnGsmaPrev = (m) =>
  `GTN ${m?.periodo ? esc(m.periodo.split('-').reverse().join('/')) : '<span class="badge badge--warning">sin fecha</span>'}`
  + ` &nbsp;·&nbsp; ${m?.totalRows ?? 0} empleados &nbsp;·&nbsp; ${m?.origen === 'app' ? 'generado por la app' : 'de Meta4'}`
  + (m?.usdSinFormula ? ` &nbsp;·&nbsp; <span class="badge badge--warning">${m.usdSinFormula} sin la fórmula del sueldo USD</span>` : '');

// La desglosada para netear el asiento informa filas, cuentas y de qué hoja las
// leyó: el libro de Marval trae también la hoja del asiento armado, y ver cuál se
// usó es lo que confirma que no se leyó la equivocada.
const metaContaNeteo = (m) =>
  `${m?.totalRows ?? 0} filas · ${m?.cuentas ?? 0} cuentas`
  + (m?.sheetName ? ` &nbsp;·&nbsp; hoja «${esc(m.sheetName)}»` : '');

// La escala informa cuántas categorías leyó y de qué pestaña — con un libro de
// varias hojas, saber cuál se usó es lo que confirma que no se leyó la equivocada.
// La planilla de novedades informa legajos y conceptos, y además las columnas
// que quedaron SIN código: es lo primero que el analista tiene que resolver en
// el Paso 2, así que se ve desde que sube el archivo (D-070).
// Lo mismo, en la casilla que recibe varios archivos: es lo que le confirma al analista que subió los correctos.
const loLeidoNovedades = (n, m) => {
  const sinCodigo = new Set((m?.columnasSinCodigo || []).filter(c => (c.celdasCargadas || 0) > 0).map(c => c.rotulo)).size;
  return `${m?.uniqueLegajos ?? 0} legajos · ${m?.conceptos?.length ?? 0} conceptos · ${n} novedades`
    + (sinCodigo > 0 ? ` · ${sinCodigo} columna${sinCodigo === 1 ? '' : 's'} sin código` : '');
};

const metaNovedades = (m) => {
  const sinCodigo = (m?.columnasSinCodigo || []).filter(c => (c.celdasCargadas || 0) > 0).length;
  return `${m?.uniqueLegajos ?? 0} legajos · ${m?.conceptos?.length ?? 0} conceptos`
    + ` &nbsp;·&nbsp; ${m?.totalRows ?? 0} novedades`
    + (sinCodigo > 0 ? ` &nbsp;·&nbsp; <span class="badge badge--warning">${sinCodigo} columnas sin código</span>` : '');
};

const metaEscalaComercio = (m) =>
  `${m?.totalRows ?? 0} categorías`
  + (m?.sheetName ? ` &nbsp;·&nbsp; hoja «${esc(m.sheetName)}»` : '')
  + ` &nbsp;·&nbsp; ${m?.escalaColumns?.length ?? 0} columnas de básico`;

// El reporte Oxbow informa filas y legajos, y cómo vino el archivo: la
// codificación y si las filas venían entre comillas son dos de los chequeos del
// control, y verlos al subirlo le dice al analista que subió el CSV crudo de
// Meta4 o el archivo final.
const metaReporteOxbow = (m) =>
  `${m?.totalRows ?? 0} filas · ${m?.uniqueLegajos ?? 0} legajos · ${m?.periodos ?? 0} períodos`
  + ` &nbsp;·&nbsp; ${m?.encoding === 'UTF-8' ? 'UTF-8' : '<span class="badge badge--warning">no está en UTF-8</span>'}`
  + ` · separador «${esc(m?.separator ?? '?')}»`
  + (m?.envuelto ? ' · filas entre comillas' : '');

const metaConceptCatalog = (m) =>
  `${m?.totalRows ?? 0} conceptos`
  + (m?.remu         ? ` · ${m.remu} remu`                   : '')
  + (m?.noRemu       ? ` · ${m.noRemu} no_remu`              : '')
  + (m?.aporte       ? ` · ${m.aporte} aportes`              : '')
  + (m?.contribucion ? ` · ${m.contribucion} contribuciones` : '');

// El "Totales de Concepto" informa además el período que declara el propio
// archivo: es lo que le permite al analista ver que no subió el mes pasado antes
// de generar un asiento con el mes equivocado.
const metaTotalesConcepto = (m) =>
  `${m?.totalRows ?? 0} registros · ${m?.uniqueLegajos ?? 0} legajos`
  + ` &nbsp;·&nbsp; ${m?.periodoTexto ? esc(m.periodoTexto) : '<span class="badge badge--warning">período no detectado</span>'}`;

// El mismo reporte leído para el cruce trae otra metadata: `periodo` ya en
// 'AAAA-MM' (no `periodoTexto`) y el aviso de si trae columna Cantidad. Con
// `metaTotalesConcepto` la línea diría "período no detectado" siempre.
const metaTotalesConceptoCruce = (m) =>
  `${m?.totalRows ?? 0} registros · ${m?.uniqueLegajos ?? 0} legajos · ${m?.conceptos?.length ?? 0} conceptos`
  + ` &nbsp;·&nbsp; ${m?.periodo ? esc(m.periodo) : '<span class="badge badge--warning">período no detectado</span>'}`
  + (m?.cantidadDisponible === false
    ? ' &nbsp;·&nbsp; <span class="badge badge--warning">sin columna Cantidad</span>' : '');

// El mismo reporte leído para el Asiento Piano: período en 'AAAA-MM' y las
// liquidaciones que trae, que es lo que el analista mira antes de generar —
// sin la de provisiones, el asiento sale sin las cuentas de provisión.
const metaTotalesConceptoAsiento = (m) =>
  `${m?.totalRows ?? 0} registros · ${m?.uniqueLegajos ?? 0} legajos`
  + ` · ${m?.liquidaciones?.length ?? 0} liquidaci${m?.liquidaciones?.length === 1 ? 'ón' : 'ones'}`
  + ` &nbsp;·&nbsp; ${m?.periodo ? esc(m.periodo) : '<span class="badge badge--warning">período no detectado</span>'}`;

const metaCuentasRedefinicion = (m) =>
  `${m?.cuentas ?? 0} cuentas · ${m?.nombresDistintos ?? 0} nombres distintos`
  + (m?.sinCuentaAReemplazar === true
    ? ' &nbsp;·&nbsp; <span class="badge badge--warning">sin columna Cuenta a Reemplazar</span>' : '');

// El reporte de Vacaciones informa cuántos legajos leyó; el de Liquidaciones,
// además, el período que declara su columna `liquidacion`: es lo que le permite
// al analista ver que no subió el mes pasado antes de generar el reporte, y que
// el archivo no mezcla períodos.
const metaVacaciones = (m) => `${m?.uniqueLegajos ?? 0} legajos`;

const metaLiquidacionesVac = (m) => {
  const periodos = m?.periodos || [];
  const periodo = periodos.length === 1
    ? esc(periodos[0].split('-').reverse().join('/'))
    : periodos.length > 1
      ? `<span class="badge badge--warning">mezcla períodos: ${esc(periodos.map(p => p.split('-').reverse().join('/')).join(', '))}</span>`
      : '<span class="badge badge--warning">período no detectado</span>';
  return `${m?.totalRows ?? 0} registros · ${m?.uniqueLegajos ?? 0} legajos · ${m?.conceptos?.length ?? 0} conceptos`
    + ` &nbsp;·&nbsp; ${periodo}`;
};

// ── Las fichas ───────────────────────────────────────────────────────────────

// El Tabulado de Axton se baja como `Liquidaciones.<fecha>`, igual que el reporte de Liquidaciones: el nombre no alcanza
// para mandarlo solo, pero dice que puede ser éste y se pregunta.
const SIGLAS_TAB_AXTON = { siglas: ['TABULADO', 'TAB', 'LIQUIDACIONES'], siglasDebiles: ['LIQUIDACIONES'] };

// El export crudo se llama `totalesconcepto.<fecha>`; el equipo lo guarda de cualquiera de las otras formas. El resumen
// por concepto, que no trae legajos, se guarda con el mismo nombre: lo rechaza el lector y dice cuál hay que bajar.
const SIGLAS_TOTALES_CONCEPTO = ['TOTALESCONCEPTO', 'TOTALES CONCEPTO', 'TOTALES CONCEPTOS', 'TOTALESDECONCEPTO',
  'TOTALES DE CONCEPTO', 'TOTALES DE CONCEPTOS', 'TOTALES POR CONCEPTO', 'TOTALES POR CONCEPTOS'];

export const FILE_TYPES = {
  nomina_maestra: {
    label: 'Nómina Maestra',
    parse: parseNominaMaestra,
    detectHeaders: detectHeadersXlsx,
    autoDetect: null,
    meta: metaLegajosConceptos,
    nameMapping: true,
    fields: [
      { key: 'legajoColumn',          label: 'Columna de Legajo',            required: true },
      { key: 'conceptColumnsStartAt', label: 'Primera columna de conceptos', required: true },
    ],
  },

  resumen_largo_excel: {
    label: 'Resumen Largo Excel',
    parse: parseResumenLargo,
    detectHeaders: detectHeadersXlsx,
    autoDetect: null,
    meta: metaLegajosConceptos,
    fields: [
      { key: 'legajoColumnLong',  label: 'Columna de Legajo',             required: true },
      { key: 'conceptCodeColumn', label: 'Columna de Código de concepto',  required: true },
      { key: 'importColumn',      label: 'Columna de Importe',             required: true },
    ],
  },

  resumen_tabulado_horizontal: {
    label: 'Resumen Tabulado Horizontal',
    parse: parseResumenTabulado,
    detectHeaders: detectHeadersXlsx,
    autoDetect: null,
    meta: metaLegajosConceptos,
    nameMapping: true,
    fields: [
      { key: 'legajoColumn',          label: 'Columna de Legajo',            required: true },
      { key: 'conceptColumnsStartAt', label: 'Primera columna de conceptos', required: true },
    ],
  },

  // El Tabulado de algunos clientes (OPmobility / Plastic Omnium Florida) llega
  // con extensión .xls pero es HTML — necesita el detector HTML-aware de
  // tabuladoControl.js. El detector plano de nominaMaestra.js no lo lee.
  tab_control: {
    label: 'Tabulado (Controles)',
    siglas: ['TABULADO', 'TAB', 'TABU', 'LIQUIDACIONES'],
    siglasDebiles: ['LIQUIDACIONES'],   // así baja el de Axton
    siglasAjenas: ['CATEGORIA', 'CATEGORIAS'],
    parse: parseTabuladoControl,
    detectHeaders: detectHeadersTabulado,
    autoDetect: autoDetectTabMapping,
    dudosas: dudosasTabulado,
    meta: metaRegistros,
    fields: [
      { key: 'empleadoColumn',        label: 'Columna de Empleado (ID)',           required: true  },
      { key: 'apellidoNombreColumn',  label: 'Columna de Apellido y Nombre',       required: false },
      { key: 'puestoColumn',          label: 'Columna de Puesto',                  required: false },
      { key: 'idCCColumn',            label: 'Columna de ID Centro de Costo',      required: false },
      { key: 'ccColumn',              label: 'Columna de Centro de Costo',         required: false },
      { key: 'deptoColumn',           label: 'Columna de Departamento/Unidad',     required: false },
      { key: 'cuilColumn',            label: 'Columna de CUIL',                    required: false },
    ],

  // ── Columnas del Tabulado que piden Brutos / GS Pers / NR ──────────────────
  //
  // Son columnas del MISMO archivo que `fields`, pero no se piden al subirlo:
  // se piden en el Paso 2, y sólo las que necesita algún control seleccionado —
  // no tiene sentido pedirle los 18 conceptos de NR a quien corre sólo Brutos.
  // Vivían en `controlsWizard.js` como cinco arrays sueltos; acá quedan junto al
  // resto de las columnas del Tabulado, que es lo que permite verificar que cada
  // `from` de un contrato de export apunte a un campo que existe de verdad.
  //
  // Cada grupo declara `requiredBy`: qué control lo pide, o `null` si va siempre.
  // Esa distinción no es cosmética — los dos consumidores usan conjuntos
  // distintos y así queda dicho en vez de quedar implícito:
  //   · el PANEL muestra los grupos activos MÁS los de `requiredBy: null`
  //   · el GATE de "no podés avanzar" mira SÓLO los grupos con `requiredBy`
  // Hoy da igual (los 5 campos compartidos son todos OPCIONAL en los contratos,
  // así que gatearlos sería un no-op), pero el día que uno suba a OBLIGATORIA la
  // diferencia importa, y este paso no es donde se decide eso.
  extraFieldGroups: [
    { id: 'brutos', requiredBy: 'brutos', fields: [
      { key: 'tabSalBaseColumn',     label: 'Sueldo — columna en Tabulado',          required: true },
      { key: 'tabACuFutAumenColumn', label: 'A_CTA_FUT_AUMEN — columna en Tabulado', required: true },
    ] },
    { id: 'gsPers', requiredBy: 'gsPers', fields: [
      { key: 'tabGtosPersonalesColumn', label: 'GTOS_PERSONALES — columna en Tabulado', required: true },
      { key: 'tabDtoCocheraColumn',     label: 'DTO_COCHERA — columna en Tabulado',      required: true },
    ] },
    { id: 'nrIndem', requiredBy: 'nr', header: 'Indemnizatorios', fields: [
      { key: 'tabIndemPreavisoColumn',  label: 'INDEM_PREAVISO — columna en Tabulado',  required: false },
      { key: 'tabSacPreavisoColumn',    label: 'SAC_PREAVISO — columna en Tabulado',    required: false },
      { key: 'tabIndemAntDespColumn',   label: 'INDEM_ANT_DESP — columna en Tabulado',  required: false },
      { key: 'tabIndemAntFalleColumn',  label: 'INDEM_ANT_FALLE — columna en Tabulado', required: false },
      { key: 'tabIndemIntegColumn',     label: 'INDEM_INTEG — columna en Tabulado',     required: false },
      { key: 'tabSacIndemIntegColumn',  label: 'SAC_INDEM_INTEG — columna en Tabulado', required: false },
      { key: 'tabIndmMaternidadColumn', label: 'INDM_MATERNIDAD — columna en Tabulado', required: false },
      { key: 'tabVacNoGozadasColumn',   label: 'VAC_NO_GOZADAS — columna en Tabulado',  required: false },
      { key: 'tabVacNoGozSacColumn',    label: 'VAC_NO_GOZ_SAC — columna en Tabulado',  required: false },
      { key: 'tabGratVacColumn',        label: 'GRAT_VAC — columna en Tabulado',        required: false },
      { key: 'tabGraVacnogSacColumn',   label: 'GRA_VACNOG_SAC — columna en Tabulado',  required: false },
      { key: 'tabIndemFuerMayColumn',   label: 'INDEM_FUER_MAY — columna en Tabulado',  required: false },
      { key: 'tabIndemEmbarazoColumn',  label: 'INDEM_EMBARAZO — columna en Tabulado',  required: false },
    ] },
    { id: 'nrOtros', requiredBy: 'nr', header: 'Otros NR', fields: [
      { key: 'tabReinHomeOficeColumn',  label: 'REIN_HOME_OFICE — columna en Tabulado', required: false },
      { key: 'tabGratExtraordColumn',   label: 'GRAT_EXTRAORD — columna en Tabulado',   required: false },
      { key: 'tabAsigPasColumn',        label: 'ASIG_PAS — columna en Tabulado',        required: false },
      { key: 'tabReintGuardColumn',     label: 'REINT_GUARD — columna en Tabulado',     required: false },
      { key: 'tabIncrementoStColumn',   label: 'INCREMENTO_ST — columna en Tabulado',   required: false },
      { key: 'tabAjusteNrColumn',       label: 'AJUSTE_NR — columna en Tabulado',       required: false },
    ] },
    // Sólo las consume el Reporte NR (`nr_reporte`, D-048/D-049): a diferencia
    // de `shared`, no las usa Brutos ni GS Pers, así que van en su propio grupo
    // atado a `requiredBy: 'nr'` en vez de mezclarse con las 5 compartidas.
    { id: 'nrIdent', requiredBy: 'nr', header: 'Identificación NR', fields: [
      { key: 'tabIdCentroTrabColumn', label: 'ID_CENTRO_TRAB — columna en Tabulado', required: false },
      { key: 'tabIdCategoriaColumn',  label: 'ID_CATEGORIA — columna en Tabulado',   required: false },
    ] },
    { id: 'shared', requiredBy: null, fields: [
      { key: 'tabNombreColumn',      label: 'Columna NOMBRE',     required: false },
      { key: 'tabApellido1Column',   label: 'Columna APELLIDO_1', required: false },
      { key: 'tabFecAltaColumn',     label: 'Columna FECHA_ALTA', required: false },
      { key: 'tabFecBajaColumn',     label: 'Columna FECHA_BAJA', required: false },
      { key: 'tabFecPagoColumn',     label: 'Columna FEC_PAGO',   required: false },
    ] },
  ],

  // CODIGO del catálogo → clave del tabExtraConfig. Lo usa la auto-detección
  // del Paso 2 para resolver por código de concepto lo que el catálogo del
  // cliente no resolvió por nombre (D-039).
  conceptCodeToKey: {
    'SAL_BASE':        'tabSalBaseColumn',
    'A_CTA_FUT_AUMEN': 'tabACuFutAumenColumn',
    'GTOS_PERSONALES': 'tabGtosPersonalesColumn',
    'DTO_COCHERA':     'tabDtoCocheraColumn',
    'INDEM_PREAVISO':  'tabIndemPreavisoColumn',
    'SAC_PREAVISO':    'tabSacPreavisoColumn',
    'INDEM_ANT_DESP':  'tabIndemAntDespColumn',
    'INDEM_ANT_FALLE': 'tabIndemAntFalleColumn',
    'INDEM_INTEG':     'tabIndemIntegColumn',
    'SAC_INDEM_INTEG': 'tabSacIndemIntegColumn',
    'INDM_MATERNIDAD': 'tabIndmMaternidadColumn',
    'VAC_NO_GOZADAS':  'tabVacNoGozadasColumn',
    'VAC_NO_GOZ_SAC':  'tabVacNoGozSacColumn',
    'GRAT_VAC':        'tabGratVacColumn',
    'GRA_VACNOG_SAC':  'tabGraVacnogSacColumn',
    'INDEM_FUER_MAY':  'tabIndemFuerMayColumn',
    'INDEM_EMBARAZO':  'tabIndemEmbarazoColumn',
    'REIN_HOME_OFICE': 'tabReinHomeOficeColumn',
    'GRAT_EXTRAORD':   'tabGratExtraordColumn',
    'ASIG_PAS':        'tabAsigPasColumn',
    'REINT_GUARD':     'tabReintGuardColumn',
    'INCREMENTO_ST':   'tabIncrementoStColumn',
    'AJUSTE_NR':       'tabAjusteNrColumn',
  },
  },

  cat_empleados: {
    label: 'Reporte de Categorías',
    siglas: ['REPORT CATEGORIA', 'REPORTE CATEGORIA', 'REPORTE CATEGORIAS', 'REPORTE DE CATEGORIA', 'REPORTE DE CATEGORIAS', 'CATEGORIA', 'CATEGORIAS', 'CATEG'],
    siglasDebiles: ['CATEGORIA', 'CATEGORIAS', 'CATEG'],
    parse: parseCatEmpleados,
    detectHeaders: detectHeadersXlsx,
    autoDetect: autoDetectCatMapping,
    meta: metaCatEmpleados,
    fields: [
      { key: 'idEmpColumn',           label: 'Columna de ID Empleado',             required: true  },
      { key: 'puestoColumn',          label: 'Columna de Puesto',                  required: true  },
      { key: 'idCenColumn',           label: 'Columna de ID Centro de Costo',      required: true  },
      { key: 'centroCostoColumn',     label: 'Columna de Centro de Costo',         required: true  },
      { key: 'departamentoColumn',    label: 'Columna de Departamento',            required: true  },
      { key: 'fBajaColumn',           label: 'Columna de Fecha de Baja (F. BAJA)', required: true  },
      { key: 'fAltaColumn',           label: 'Columna de Fecha de Alta (F. ALTA)', required: false },
      { key: 'apellidoColumn',        label: 'Columna de Apellido',                required: false },
      { key: 'nombreColumn',          label: 'Columna de Nombre',                  required: false },
      { key: 'cuilColumn',            label: 'Columna de CUIL',                    required: false },
      { key: 'idPueColumn',           label: 'Columna de ID Puesto',               required: false },
    ],
  },

  brutos_file: {
    label: 'Reporte de Brutos',
    siglas: ['BRUTOS', 'REPORTE BRUTO', 'REPORTE DE BRUTO', 'BRUTO'],
    siglasDebiles: ['BRUTO'],
    siglasAjenas: ['NETO', 'NETOS'],   // «Neto a bruto» es una planilla de cálculo
    parse: parseBrutos,
    detectHeaders: detectHeadersXlsx,
    autoDetect: autoDetectBrutosMapping,
    dudosas: dudosasBrutos,
    meta: metaRegistros,
    fields: [
      { key: 'legajoColumn',          label: 'Columna de Legajo',                  required: true  },
      { key: 'salBaseColumn',         label: 'Columna de SAL_BASE',                required: false },
      { key: 'aCuFutAumenColumn',     label: 'Columna de A_CTA_FUT_AUMEN',         required: false },
    ],
  },

  gs_pers_file: {
    label: 'Reporte de GS Pers (Gastos Personales y Cochera)',
    siglas: ['GS_PERS', 'GSPERS', 'GASTOS PERSONALES', 'GTOS_PERSONALES'],
    parse: parseGsPers,
    detectHeaders: detectHeadersXlsx,
    autoDetect: autoDetectGsPersMapping,
    dudosas: dudosasGsPers,
    meta: metaRegistros,
    fields: [
      { key: 'legajoColumn',          label: 'Columna de Legajo',                  required: true  },
      { key: 'gtosPersonalesColumn',  label: 'Columna de GTOS_PERSONALES',         required: false },
      { key: 'dtoCocheraColumn',      label: 'Columna de DTO_COCHERA',             required: false },
    ],
  },

  nr_file: {
    label: 'Reporte de NR (No Remunerativos)',
    siglas: ['NR'],
    parse: parseNr,
    detectHeaders: detectHeadersXlsx,
    autoDetect: autoDetectNrMapping,
    dudosas: dudosasNr,
    meta: metaRegistros,
    fields: [
      { key: 'legajoColumn',          label: 'Columna de Legajo',                  required: true  },
      { key: 'reinHomeOficeColumn',   label: 'Columna de REIN_HOME_OFICE',         required: false },
      { key: 'indemPreavisoColumn',   label: 'Columna de INDEM_PREAVISO',          required: false },
      { key: 'sacPreavisoColumn',     label: 'Columna de SAC_PREAVISO',            required: false },
      { key: 'indemAntDespColumn',    label: 'Columna de INDEM_ANT_DESP',          required: false },
      { key: 'indemAntFalleColumn',   label: 'Columna de INDEM_ANT_FALLE',         required: false },
      { key: 'indemIntegColumn',      label: 'Columna de INDEM_INTEG',             required: false },
      { key: 'sacIndemIntegColumn',   label: 'Columna de SAC_INDEM_INTEG',         required: false },
      { key: 'indmMaternidadColumn',  label: 'Columna de INDM_MATERNIDAD',         required: false },
      { key: 'vacNoGozadasColumn',    label: 'Columna de VAC_NO_GOZADAS',          required: false },
      { key: 'vacNoGozSacColumn',     label: 'Columna de VAC_NO_GOZ_SAC',          required: false },
      { key: 'gratVacColumn',         label: 'Columna de GRAT_VAC',                required: false },
      { key: 'graVacnogSacColumn',    label: 'Columna de GRA_VACNOG_SAC',          required: false },
      { key: 'indemFuerMayColumn',    label: 'Columna de INDEM_FUER_MAY',          required: false },
      { key: 'indemEmbarazoColumn',   label: 'Columna de INDEM_EMBARAZO',          required: false },
      { key: 'gratExtraordColumn',    label: 'Columna de GRAT_EXTRAORD',           required: false },
      { key: 'asigPasColumn',         label: 'Columna de ASIG_PAS',               required: false },
      { key: 'reintGuardColumn',      label: 'Columna de REINT_GUARD',             required: false },
      { key: 'incrementoStColumn',    label: 'Columna de INCREMENTO_ST',           required: false },
      { key: 'ajusteNrColumn',        label: 'Columna de AJUSTE_NR',               required: false },
    ],
  },

  rend_file: {
    label: 'Reporte de Rendimiento',
    siglas: ['RENDIMIENTO', 'REND'],
    siglasAjenas: ['EMPLEADO', 'EMPLEADOS', 'EMPLE', 'EE', 'LEGAJO'],
    parse: parseRendimiento,
    detectHeaders: detectHeadersRendimiento,
    autoDetect: autoDetectRendimientoMapping,
    dudosas: dudosasRendimiento,
    meta: metaRegistros,
    // Rendimiento vs Asiento lo pide en una casilla multi-archivo (D-109): el
    // mes puede venir partido en varios reportes, uno por empresa o convenio.
    // Rendimiento vs Tabulado lo sigue pidiendo de a uno.
    multiCopy: {
      article:   'el',
      hint:      'Podés soltar juntos los reportes del mismo mes (uno por empresa o convenio).',
      note:      'Todos tienen que traer las mismas columnas. Un centro de costo que aparece en más de un archivo se suma.',
      rowsLabel: n => `${n} fila${n !== 1 ? 's' : ''} de centro de costo`,
      dupHint:   'revisá que no sea el mismo reporte subido dos veces.',
    },
    fields: [
      { key: 'ccCodeColumn',     label: 'Columna de código CC (1ª col., sin encabezado)', required: false },
      { key: 'ccNameColumn',     label: 'Columna de Centro de Costo',                     required: true  },
      { key: 'precioColumn',     label: 'Columna de PRECIO',                               required: true  },
      { key: 'estimuloColumn',   label: 'Columna de ASIG. ESTÍMULO',                      required: false },
      { key: 'retirosColumn',    label: 'Columna de RETIROS',                              required: false },
      { key: 'cargasColumn',     label: 'Columna de CARGAS SOCIALES',                     required: false },
      { key: 'provMesColumn',    label: 'Columna de PROVISIÓN MES',                       required: false },
      { key: 'provCcssColumn',   label: 'Columna de PROV. CCSS MES',                      required: false },
      // `detectIfMissing`: la columna es nueva y los perfiles ya guardados no la
      // traen; sin esto el analista tendría que elegirla a mano.
      { key: 'falColumn',        label: 'Columna de FAL',                                  required: false, detectIfMissing: true },
      { key: 'costoTotalColumn', label: 'Columna de COSTO TOTAL',                         required: false },
    ],
  },

  costo_total_file: {
    label: 'Reporte de Costo Total (por empleado)',
    // Meta4 lo baja como `rendimiento_x_emple`, sin la palabra "costo".
    siglas: ['COSTO_TOTAL', 'COSTO', 'RENDIMIENTO_X_EMPLE'],
    siglasDebiles: ['COSTO'],
    siglasAjenas: ['CENTRO', 'CENTROS', 'CC'],
    parse: parseCostoTotal,
    // Trae el legajo en la primera columna, sin título: el detector la nombra
    // para que el Paso 2 la pueda ofrecer (mismo caso que `rend_file`).
    detectHeaders: detectHeadersCostoTotal,
    autoDetect: autoDetectCostoTotalMapping,
    dudosas: dudosasCostoTotal,
    meta: metaRegistros,
    fields: [
      { key: 'legajoColumn',     label: 'Columna de Legajo (ID Empleado, suele ser la 1ª col., sin título)', required: true },
      { key: 'costoTotalColumn', label: 'Columna de COSTO TOTAL',          required: true },
    ],
  },

  // Catálogo de conceptos: formato fijo, no requiere mapeo de columnas.
  concept_catalog: {
    label: 'Catálogo de Conceptos',
    siglas: ['CATALOGO'],
    siglasAjenas: ['EMPLEADO', 'EMPLEADOS'],   // «Catalogo de Empleados» es el Reporte de Categorías
    parse: parseConceptCatalog,
    detectHeaders: detectHeadersXlsx,
    autoDetect: null,
    meta: metaConceptCatalog,
    fixedFormat: true,
    fields: [],
  },

  // Contabilidad Desglosada (CONTA): formato fijo, encabezados constantes.
  // `flow: 'multi'` — se suben varios Excel del mismo formato en una sola
  // corrida, típicamente porque se juntan varios meses en el mismo control. El
  // flujo multi-archivo arma su propia línea por archivo ("N filas con CC") y su
  // propio `fileName` combinado, así que `meta` no lo lee nadie: queda en el
  // molde que le tocaba antes (ver el Paso 1) y no se le inventa uno nuevo para
  // un consumidor que no existe.
  conta_file: {
    label: 'Contabilidad Desglosada',
    siglas: ['CONTA', 'CONTABILIDAD'],
    siglasAjenas: ['CONTROL'],
    reporte: 'contabilidad_desglosada',
    parse: parseConta,
    detectHeaders: detectHeadersXlsx,
    autoDetect: null,
    meta: metaLegajosConceptos,
    flow: 'multi',
    // Además de juntar las filas, suma las "sin CC descartadas" de cada archivo.
    merge: mergeContaFiles,
    multiCopy: {
      article:   'la',
      hint:      'Podés soltar varios meses juntos.',
      note:      'Podés soltar varios meses juntos — se avisa si dos comparten filas idénticas.',
      rowsLabel: n => `${n} fila${n !== 1 ? 's' : ''} con CC`,
      dupHint:   'revisá que no sea el mismo período subido dos veces.',
    },
    fields: [],
  },

  // Contabilidad Desglosada para el Neteo del asiento (Marval). Es el MISMO
  // Excel que `conta_file`, pero leído entero: `parseConta` descarta las filas
  // sin nombre de centro de costo (en Marval son las de pasivo y provisiones,
  // la mitad del asiento) y no lee el nombre del centro, que el asiento lleva
  // como NOMBRE2. Tipo aparte y no una opción de `conta_file`: cada tipo tiene
  // un solo lector, y Rendimiento vs Asiento (también de Marval) usa el otro.
  //
  // No hay columnas que mapear —el lector busca la hoja y las columnas por sus
  // títulos— pero pasa por la vista previa: es lo que le muestra al analista que
  // subió la desglosada del mes y no el asiento ya armado.
  conta_neteo_file: {
    label: 'Contabilidad Desglosada de Meta4',
    siglas: ['CONTA', 'CONTABILIDAD'],
    siglasAjenas: ['CONTROL'],
    reporte: 'contabilidad_desglosada',
    parse: parseContaNeteo,
    detectHeaders: detectHeadersContaNeteo,
    autoDetect: null,
    meta: metaContaNeteo,
    fields: [],
  },

  // CC x Empleado: formato fijo, encabezados constantes.
  cc_x_ee_file: {
    label: 'CC x Empleado',
    siglas: ['CC_X_EMPLEADO', 'CC_X_EE', 'CCXEE'],
    parse: parseCcXEmpleado,
    detectHeaders: detectHeadersXlsx,
    autoDetect: null,
    meta: metaRegistros,
    fixedFormat: true,
    fields: [],
  },

  // Acreditaciones (export contacred de Axton): formato fijo, igual en todas las
  // cuentas de Axton. El parser resuelve las columnas por nombre y avisa cuáles
  // faltan si el archivo no es el esperado.
  // **Sin `fixedFormat`, a propósito:** no tiene columnas que mapear pero sí pasa
  // por la pantalla de vista previa + "Confirmar y procesar".
  acreditaciones_file: {
    label: 'Acreditaciones (export de Axton)',
    siglas: ['ACREDITACIONES', 'CONTACRED'],
    parse: parseAcreditaciones,
    detectHeaders: detectHeadersXlsx,
    autoDetect: null,
    meta: metaRegistros,
    fields: [],
  },

  // Acumuladores (export repacumuladores de Axton): formato fijo. Se sube un
  // crudo por cada mes de la ventana del SAC teórico (RG 4030: 2 meses ·
  // RG 4003: hasta 8), y cada archivo lleva su propio período — de ahí
  // `flow: 'multi-periodo'` y no `'multi'` a secas.
  //
  // Hasta D-048 la zona de drop tenía su propio `dropLabel` ("Acumuladores
  // (Axton)"), distinto de la etiqueta del tipo — divergencia anterior a la
  // ficha, preservada a propósito en un paso de cero cambio de comportamiento.
  // D-050 la unificó: sin `dropLabel`, la zona de drop cae al mismo fallback
  // que ya usa CONTA (`dropLabelFor` → `fileTypeLabel`).
  acumuladores_file: {
    label: 'Acumuladores (export de Axton)',
    siglas: ['ACUMULADORES', 'REPACUMULADORES'],
    dropHint: ' (uno por mes)',
    parse: parseAcumuladores,
    detectHeaders: detectHeadersAcumuladores,
    autoDetect: null,
    meta: metaRegistros,
    flow: 'multi-periodo',
    fields: [],
  },

  // Tabulado de Axton (.xlsx real) — el de la quincena ACTUAL del control de
  // Variación entre quincenas. **No es el mismo archivo que `tab_control`**: ése
  // es el Tabulado de Meta4 (HTML disfrazado de .xls, una columna por concepto) y
  // este trae un PAR de columnas por concepto (Cant / Imp) con los
  // subencabezados en la fila 2. Los dos parsers no son intercambiables.
  //
  // `fields: []` y **sin `fixedFormat`, a propósito**: no hay columnas que mapear
  // —el parser las resuelve por nombre y los conceptos por código— pero sí pasa
  // por la vista previa + "Confirmar y procesar", que es lo único que le muestra
  // al analista que subió la quincena que quería (los dos archivos del mes se
  // llaman casi igual). Mismo criterio que `acreditaciones_file`.
  tab_axton_file: {
    label: 'Tabulado de Axton — quincena actual',
    ...SIGLAS_TAB_AXTON,
    parse: parseTabAxton,
    detectHeaders: detectHeadersTabAxton,
    autoDetect: null,
    meta: metaTabAxton,
    fields: [],
  },

  // El reporte de variaciones que exporta Axton: el archivo CONTRA el que se
  // controla lo generado. Es opcional en el control — sin él, el control genera
  // el reporte y no compara nada.
  pop_variac_file: {
    label: 'Reporte de variaciones de Axton',
    siglas: ['VARIAC', 'VARIACIONES'],
    parse: parseVariacAxton,
    detectHeaders: detectHeadersVariacAxton,
    autoDetect: null,
    meta: metaRegistros,
    fields: [],
  },

  // Conceptos liquidados de FINADIET (excel "FINADIET CONCEPTOS" de Meta4). Las
  // 4 primeras son requeridas: sin los dos códigos de cuenta, el importe y el
  // centro de costo no hay asiento posible, y completarlas con nada sería
  // exactamente el default silencioso que CLAUDE.md prohíbe. Las otras 4 son
  // rótulos del entregable: si faltan, la celda sale vacía y se avisa.
  //
  // El excel abre con filas de título: con el detector plano, los desplegables
  // del mapeo listarían el texto del título en vez de las columnas.
  asiento_conceptos_file: {
    label: 'Conceptos liquidados de FINADIET (Meta4)',
    siglas: ['FINADIET CONCEPTOS', 'FINADIET'],
    siglasDebiles: ['FINADIET'],   // lo lleva cualquier archivo del cliente
    parse: parseFinadietAsiento,
    detectHeaders: detectHeadersFinadietAsiento,
    autoDetect: autoDetectFinadietAsientoMapping,
    meta: metaRegistros,
    fields: [
      { key: 'cuentaDebeColumn',        label: 'Columna de Código de cuenta Debe',   required: true  },
      { key: 'cuentaHaberColumn',       label: 'Columna de Código de cuenta Haber',  required: true  },
      { key: 'importeColumn',           label: 'Columna de Importe',                 required: true  },
      { key: 'centroColumn',            label: 'Columna de Centro de Costo',         required: true  },
      { key: 'cuentaDebeNombreColumn',  label: 'Columna de Nombre de cuenta Debe',   required: false },
      { key: 'cuentaHaberNombreColumn', label: 'Columna de Nombre de cuenta Haber',  required: false },
      { key: 'nroConceptoColumn',       label: 'Columna de Código de concepto',      required: false },
      { key: 'conceptoColumn',          label: 'Columna de Concepto',                required: false },
    ],
  },

  // Totales de Concepto (Axton): el reporte largo con las cuentas contables de
  // cada concepto, origen de la Contabilidad Desglosada. Baja como .xls que en
  // realidad es HTML (~23 MB) o como .xlsx real; el parser reconoce los dos.
  //
  // No declara columnas a mapear —las resuelve por nombre de encabezado— pero
  // **no** es `fixedFormat`: pasa por la pantalla de vista previa, que es lo
  // único que le muestra al analista que subió el reporte correcto y del mes
  // correcto antes de procesar 5.000 filas (mismo criterio que
  // `acreditaciones_file`).
  totales_concepto_file: {
    label: 'Totales de Concepto (export de Axton)',
    siglas: SIGLAS_TOTALES_CONCEPTO,
    reporte: 'totales_concepto',
    parse: parseTotalesConcepto,
    detectHeaders: detectHeadersTotalesConcepto,
    autoDetect: null,
    meta: metaTotalesConcepto,
    fields: [],
  },

  // El mismo "Totales de Concepto", leído para el Asiento Piano: además de las
  // cuentas exige sus CÓDIGOS ("Codigo Debe"/"Codigo Haber") y las dos
  // dimensiones de la línea (Sector Interno y Cal. Profesional). Es otro tipo y
  // no `totales_concepto_file` porque el parser es otro: el de la desglosada no
  // exige los códigos, y un export sin ellos le sirve a COTY pero acá dejaría un
  // asiento vacío. Sin columnas que mapear (se resuelven por nombre), pero pasa
  // por la vista previa, igual que `totales_concepto_file`.
  totales_concepto_asiento_file: {
    label: 'Totales de Concepto (export de Axton, con los códigos de cuenta)',
    // En Piano se guarda como «Conta Desglosada Axton».
    siglas: [...SIGLAS_TOTALES_CONCEPTO, 'CONTA DESGLOSADA'],
    reporte: 'totales_concepto',
    parse: parseTotalesConceptoAsiento,
    detectHeaders: detectHeadersTotalesConceptoCruce,
    autoDetect: null,
    meta: metaTotalesConceptoAsiento,
    fields: [],
    dropHint: ' — bajalo con "Liquidación: Todas"',
  },

  // Reporte de Cuentas de Redefinición: la tabla de equivalencias nombre de
  // cuenta → código del plan de cuentas del cliente. Es lo que convierte la
  // desglosada en asiento.
  cuentas_redefinicion_file: {
    label: 'Reporte de Cuentas de Redefinición del cliente',
    siglas: ['REPORTECUENTASREDEFINICION', 'CUENTAS REDEFINICION', 'PLAN DE CUENTAS'],
    parse: parseCuentasRedefinicion,
    detectHeaders: detectHeadersCuentasRedefinicion,
    autoDetect: null,
    meta: metaCuentasRedefinicion,
    fields: [],
  },

  // Escala salarial del convenio de Comercio: la planilla que el estudio
  // mantiene con el básico por categoría, una columna por mes. La usa el Control
  // de Netos para verificar que el básico liquidado sea el de la categoría.
  //
  // **Sin `fixedFormat`, a propósito**: no hay columnas que mapear —el parser
  // resuelve la categoría y toma como escala toda columna con importes— pero sí
  // pasa por la vista previa + "Confirmar y procesar", que es lo único que le
  // muestra al analista que subió la planilla que quería. El archivo real trae
  // varias pestañas (el cálculo de sueldos, los tabulados de prueba) y el parser
  // elige la de la escala; ver esa confirmación es lo que evita que se controle
  // contra una hoja equivocada. Mismo criterio que `acreditaciones_file`.
  // Planilla de novedades / importador de Axton (la familia ExpNov): el archivo
  // de entrada del generador de importador (N1, D-070). No tiene columnas que
  // mapear —el lector reconoce la fila de encabezados por firma, nunca por
  // posición— pero pasa igual por la vista previa: con hojas ocultas y un bloque
  // de identificación que mide entre 3 y 31 columnas, ver qué leyó es lo único
  // que le confirma al analista que subió la planilla correcta. Mismo criterio
  // que `acreditaciones_file`.
  novedades_axton_file: {
    label: 'Planilla de novedades del cliente (Axton)',
    siglas: ['EXPNOV', 'NOVEDADES', 'F2', 'IMPORTADOR'],
    // La planilla y el importador tienen el mismo formato y el lector acepta los dos: los separa el nombre.
    siglasDebiles: ['F2', 'IMPORTADOR'],
    siglasAjenas: ['F2', 'IMPORTADOR', 'IMPO', 'IMPORT', 'IMPORTAR'],
    parse: parseExpNov,
    // Una por unidad organizativa, todas juntas (D-175): `merge` deja anotado de qué archivo salió cada cosa.
    merge: mergeExpNov,
    multiCopy: {
      article:   'la',
      hint:      'Si el cliente tiene varias unidades organizativas, soltá todas las planillas juntas.',
      note:      'Va una planilla por unidad organizativa, todas del mismo mes. Sale un importador por cada una.',
      rowsLabel: loLeidoNovedades,
      avisaNombre: true,
      dupHint:   'revisá que no sea la misma planilla subida dos veces.',
    },
    detectHeaders: detectHeadersExpNov,
    autoDetect: null,
    meta: metaNovedades,
    fields: [],
  },

  // Tabulado de Axton para el cruce de Novedades vs Liquidación (N2, D-070).
  // Existe además de `tab_axton_file` porque usa el lector **tolerante**
  // (`readTabAxton`, D-072) y no el estricto: cinco de los siete clientes Axton
  // exportan sin ninguna columna Cant, cuatro traen preámbulo y dos traen el
  // TOTAL GENERAL duplicado, y el estricto los rechaza. Ampliar el estricto
  // cambiaría, de paso, el resultado del control de Variación entre quincenas de
  // POP, que ya corre en producción — por eso son dos.
  //
  // Comparte el `detectHeaders` de la vista previa con el estricto (lee la fila 1
  // de la primera hoja): con preámbulo se ve el preámbulo, que es exactamente lo
  // que el analista ya ve hoy en el control de POP.
  tab_axton_cruce_file: {
    label: 'Tabulado de Axton del período (para cruzar novedades)',
    ...SIGLAS_TAB_AXTON,
    reporte: 'tabulado_axton_mes',
    parse: readTabAxton,
    detectHeaders: detectHeadersTabAxton,
    autoDetect: null,
    meta: metaTabAxtonCruce,
    fields: [],
  },

  // GTN GSMA desde Tabulado Axton (specs/gtn-gsma-axton.md §2): el Tabulado de
  // Axton del mes, con el MISMO lector tolerante que N2 (`readTabAxton`, D-072)
  // más un corte propio para el `.xls` que exporta Axton (una página web sin los
  // datos adentro), que tiene que decir qué hacer y no "no encontré encabezados".
  // Ficha propia y no alias de la de arriba: la etiqueta de la zona de drop es
  // la del tipo, y "para cruzar novedades" acá confundiría.
  tab_axton_gtn_file: {
    label: 'Tabulado de Axton del mes (.xls o .xlsx)',
    ...SIGLAS_TAB_AXTON,
    reporte: 'tabulado_axton_mes',
    parse: readTabuladoAxtonGtn,
    detectHeaders: detectHeadersTabuladoAxtonGtn,
    autoDetect: null,
    meta: metaTabAxtonGtn,
    fields: [],
  },

  // El GTN de GSMA del mes anterior: el .xls de Meta4 o el .xlsx que generó la
  // app. No hay columnas que mapear —el parser las busca por título— pero pasa
  // por la vista previa, que es lo que le confirma al analista que subió el GTN
  // y no otro Excel (mismo criterio que `acreditaciones_file`).
  gtn_gsma_prev_file: {
    label: 'GTN del mes anterior (.xls de Meta4 o el .xlsx que generó la app)',
    anteriorDe: 'gtn',
    aceptaDeLaApp: true,
    dropLabel: 'GTN del mes anterior',
    siglas: ['GTN', 'GROSS'],
    siglasAjenas: ['ACTUAL'],
    parse: parseGtnGsma,
    detectHeaders: detectHeadersGtnGsma,
    autoDetect: null,
    meta: metaGtnGsmaPrev,
    fields: [],
  },

  // "Totales de Concepto" para el cruce de Novedades vs Liquidación (N2, D-070).
  // Existe además de `totales_concepto_file` porque usa `readTotalesConcepto` y
  // no `parseTotalesConcepto`: el del cruce devuelve importes y cantidades ya
  // numéricos y **no exige las cuentas contables** (el export que se baja para
  // comparar novedades puede venir sin ellas y sirve igual), mientras el de la
  // Contabilidad Desglosada las necesita y devuelve strings crudos.
  totales_concepto_cruce_file: {
    label: 'Totales de Concepto del período (para cruzar novedades)',
    siglas: SIGLAS_TOTALES_CONCEPTO,
    reporte: 'totales_concepto',
    parse: readTotalesConcepto,
    // La vista previa tiene que mirar la MISMA hoja que el lector: con la de
    // `totales_concepto_file` lee la primera hoja del libro, y un export con una
    // portada adelante no se puede ni subir.
    detectHeaders: detectHeadersTotalesConceptoCruce,
    autoDetect: null,
    meta: metaTotalesConceptoCruce,
    fields: [],
  },

  // Saldo de vacaciones (COTY): los dos archivos de Axton. Bajan como .xls que es
  // HTML (Liquidaciones, también como .xlsx real) y se leen por nombre de
  // encabezado. No hay columnas que mapear, pero pasan por la vista previa:
  // ver los encabezados que se leyeron es lo único que le confirma al analista
  // que subió el archivo que era (mismo criterio que `acreditaciones_file`).
  vacaciones_axton_file: {
    label: 'Reporte de Vacaciones (export de Axton)',
    siglas: ['VACACIONES'],
    siglasAjenas: ['LIQUIDADAS', 'LIQUIDACION', 'LIQUIDACIONES'],
    parse: parseVacaciones,
    detectHeaders: detectHeadersVacaciones,
    autoDetect: null,
    meta: metaVacaciones,
    fields: [],
  },

  liquidaciones_vac_file: {
    label: 'Reporte de Liquidaciones — totales por concepto (export de Axton)',
    siglas: ['LIQUIDACIONES'],
    parse: parseLiquidacionesVac,
    detectHeaders: detectHeadersLiquidaciones,
    autoDetect: null,
    meta: metaLiquidacionesVac,
    fields: [],
  },

  escala_comercio_file: {
    label: 'Escala salarial del convenio de Comercio',
    // La zona de drop arma su título como "Arrastrá el <label>", así que un
    // nombre femenino queda mal concordado. Es el caso para el que existe
    // `dropLabel`: el nombre del tipo se mantiene completo y sin abreviar
    // (pedido de Willy, 2026-08-19) y la frase de la zona de drop se lee bien.
    dropLabel: 'archivo de la escala salarial del convenio de Comercio',
    siglas: ['ESCALA', 'FORMULA', 'SUELDOS'],
    siglasDebiles: ['FORMULA', 'SUELDOS'],
    parse: parseEscalaComercio,
    detectHeaders: detectHeadersEscalaComercio,
    autoDetect: null,
    meta: metaEscalaComercio,
    fields: [],
  },

  // Reporte Oxbow de COPETRO: el CSV que se sube al portal de Oxbow (20
  // columnas fijas). Es el único tipo que no es Excel, así que declara sus
  // `extensions` y se lee con su propio parser de texto, no con `leerLibro()`.
  // No hay columnas que mapear —se buscan por título—, pero pasa por la vista
  // previa: es lo que le confirma al analista que subió el reporte y no otro CSV
  // (mismo criterio que `acreditaciones_file`).
  reporte_oxbow_file: {
    label: 'Reporte Oxbow (el CSV que se sube al portal)',
    dropLabel: 'CSV del reporte Oxbow',
    dropHint: ' (también el que sale de Meta4 con cada fila entre comillas)',
    extensions: ['.csv'],
    siglas: ['OXBOW'],
    parse: parseReporteOxbow,
    detectHeaders: detectHeadersReporteOxbow,
    autoDetect: null,
    meta: metaReporteOxbow,
    fields: [],
  },
};

// Tabulado del período anterior (control de Variaciones): es el MISMO archivo
// que el Tabulado del período actual, sólo que de otro mes. Comparte la ficha en
// vez de declarar una copia recortada — así el perfil de columnas que el cliente
// ya tiene guardado sirve para los dos slots, y una columna nueva del Tabulado
// no hay que acordarse de agregarla dos veces.
FILE_TYPES.tab_prev_file = {
  ...FILE_TYPES.tab_control,
  label: 'Tabulado del período anterior',
  anteriorDe: 'tab_control',
  aliasOf: 'tab_control',
};

// Tabulado de Axton de la quincena ANTERIOR (control de Variación entre
// quincenas de POP): el MISMO archivo que el de la quincena actual, de la
// quincena de antes. Comparte la ficha por el mismo motivo que `tab_prev_file`
// comparte la de `tab_control`, y existe como tipo aparte porque la zona de drop
// se rotula con la etiqueta del TIPO: con un solo tipo, los dos casilleros
// dirían lo mismo y el analista no sabría cuál es cuál.
FILE_TYPES.tab_axton_prev_file = {
  ...FILE_TYPES.tab_axton_file,
  label: 'Tabulado de Axton — quincena anterior',
  anteriorDe: 'tab_axton_file',
  aliasOf: 'tab_axton_file',
};

// Tabulados de la segunda y tercera empresa del grupo (Control de Netos de
// Sportline, que liquida por tres razones sociales). Es el MISMO archivo que el
// Tabulado, de otra empresa: comparten la ficha por el mismo motivo que
// `tab_prev_file` comparte la de `tab_control`, y existen como tipos aparte
// porque la zona de drop se rotula con la etiqueta del TIPO — con un solo tipo,
// los tres casilleros dirían lo mismo y el analista no sabría cuál es cuál.
FILE_TYPES.tab_empresa2_file = {
  ...FILE_TYPES.tab_control,
  label: 'Tabulado — segunda empresa',
  aliasOf: 'tab_control',
};

FILE_TYPES.tab_empresa3_file = {
  ...FILE_TYPES.tab_control,
  label: 'Tabulado — tercera empresa',
  aliasOf: 'tab_control',
};

// Tabulado de la otra empresa del cliente para los dos Rendimientos (Marval liquida
// por dos empresas y el Reporte de Costo Total trae a las dos juntas). Es el
// MISMO archivo que el Tabulado, de la otra empresa: comparte la ficha como
// `tab_empresa2_file`, y no reusa ése porque la zona de drop se rotula con la
// etiqueta del TIPO, y "segunda empresa" no es como lo dice este control (acá no
// hay primera ni segunda: da igual cuál va en cada casillero).
FILE_TYPES.tab_otra_empresa_file = {
  ...FILE_TYPES.tab_control,
  label: 'Tabulado — la otra empresa (01 o 03)',
  aliasOf: 'tab_control',
};

// Los dos casilleros que reciben el importador lo piden igual: uno por unidad organizativa, todos juntos (D-175).
const MULTI_IMPORTADOR = {
  article:   'el',
  hint:      'Si el cliente tiene varias unidades organizativas, soltá todos los importadores juntos.',
  note:      'Va un importador por unidad organizativa, todos del mismo mes.',
  rowsLabel: loLeidoNovedades,
  avisaNombre: true,
  dupHint:   'revisá que no sea el mismo importador subido dos veces.',
};

// Importador F2 ya armado (generador de importador de novedades, D-070): el
// MISMO formato que la planilla de novedades —es un archivo de la familia
// ExpNov— pero en el otro extremo del circuito. Es opcional: sin él el control
// genera el importador y no compara nada; con él, el control dice qué difiere
// entre lo que arma la app y lo que se subió a mano. Existe como tipo aparte
// —y no como un segundo casillero del mismo tipo— porque la zona de drop se
// rotula con la etiqueta del TIPO.
FILE_TYPES.f2_armado_file = {
  ...FILE_TYPES.novedades_axton_file,
  label: 'Importador F2 ya armado (para controlar lo generado)',
  aliasOf: 'novedades_axton_file',
  aceptaDeLaApp: true,
  multiCopy: MULTI_IMPORTADOR,
  siglasDebiles: ['NOVEDADES', 'EXPNOV'],
  siglasAjenas: [],
  reporte: 'importador_novedades',
};

// Importador de novedades del período, entrada del cruce contra la liquidación
// (N2, D-070). El MISMO formato que los dos de arriba —los tres son de la familia
// ExpNov— pero es otro papel en el circuito: acá el importador es el punto de
// partida y no la salida. Tipo aparte y no un tercer casillero del mismo tipo,
// por el mismo motivo que `f2_armado_file`: la zona de drop se rotula con la
// etiqueta del TIPO.
FILE_TYPES.f2_cruce_file = {
  ...FILE_TYPES.novedades_axton_file,
  label: 'Importador de novedades del período (el que se subió a Axton)',
  aliasOf: 'novedades_axton_file',
  aceptaDeLaApp: true,
  multiCopy: MULTI_IMPORTADOR,
  siglasDebiles: ['NOVEDADES', 'EXPNOV'],
  siglasAjenas: [],
  reporte: 'importador_novedades',
};

// Tabulado del mes anterior del Control de Netos. **No es `tab_prev_file`**: ése
// es el del control de Variaciones y tiene su propio hueco en el layout de ese
// paso (`#js-var-prev-upload`, que `tests/fileTypes.test.js` fija). Acá el
// archivo va a la lista de abajo como cualquier otro, así que necesita un tipo
// propio — y de paso una etiqueta en los términos de este control ("mes" y no
// "período", que es como lo nombra el analista de Sportline).
FILE_TYPES.tab_netos_prev_file = {
  ...FILE_TYPES.tab_control,
  label: 'Tabulado del mes anterior',
  anteriorDe: 'tab_control',
  aliasOf: 'tab_control',
};

// ── Accesos ──────────────────────────────────────────────────────────────────
// Todo lo que `fileUpload.js` necesita saber de un tipo de archivo sale de acá.
// Un tipo desconocido no se completa con un default: `parseFor` corta con un
// error que dice cuál era, y el resto degrada a algo visible (la etiqueta cae al
// id del tipo, los campos a lista vacía).

/** Campos de mapeo de un tipo, o `[]` si el formato es fijo o el tipo no existe. */
export function fieldsFor(fileType) {
  return FILE_TYPES[fileType]?.fields || [];
}

/** Los otros tipos que comparten la ficha de éste (`aliasOf`): el mismo reporte de otro mes o de otra empresa. */
export function mismoReporteQue(fileType) {
  const base = FILE_TYPES[fileType]?.aliasOf || fileType;
  return Object.keys(FILE_TYPES).filter(k => k !== fileType && (k === base || FILE_TYPES[k].aliasOf === base));
}

/** De una lista de archivos cargados, los Tabulados de este mes: uno, o uno por empresa si el cliente tiene más de una. */
export function tabuladosDelMes(files) {
  const tipos = ['tab_control', ...mismoReporteQue('tab_control')].filter(t => !anteriorDe(t));
  return (files || []).filter(f => tipos.includes(f?.fileType));
}

/** De qué tipo es el mes anterior, o `null`. */
export function anteriorDe(fileType) {
  return FILE_TYPES[fileType]?.anteriorDe || null;
}

/** Lo que ve el analista en la zona de drop. */
export function fileTypeLabel(fileType) {
  return FILE_TYPES[fileType]?.label || fileType;
}

/** ¿Se parsea derecho, sin formulario de mapeo? (ver la nota de arriba) */
export function isFixedFormat(fileType) {
  return FILE_TYPES[fileType]?.fixedFormat === true;
}

/**
 * Cómo se sube este tipo: 'single' (un archivo por slot, el caso normal),
 * 'multi' (N archivos que se concatenan) o 'multi-periodo' (N archivos, cada
 * uno con su mes). Un tipo sin `flow` declarado es 'single' — el default es el
 * caso de 15 de los 17 tipos, y declararlo en cada ficha sería ruido.
 */
export function flowFor(fileType, slotFlow = null) {
  // El slot del registry gana sobre la ficha (D-109): el mismo tipo de archivo
  // puede subirse de a varios en un control y de a uno en otro.
  return slotFlow || FILE_TYPES[fileType]?.flow || 'single';
}

/** Cómo se juntan los archivos de una casilla multi, o `null` (= el genérico). */
export function mergeFor(fileType) {
  return FILE_TYPES[fileType]?.merge || null;
}

const MULTI_COPY_DEFAULT = {
  article:   'el',
  hint:      'Podés soltar varios archivos juntos.',
  note:      'Podés soltar varios archivos juntos — se avisa si dos comparten filas idénticas.',
  rowsLabel: n => `${n} fila${n !== 1 ? 's' : ''}`,
  dupHint:   'revisá que no sea el mismo archivo subido dos veces.',
};

/**
 * Textos de la casilla multi-archivo de este tipo: el artículo del título
 * ("Arrastrá la Contabilidad…" / "Arrastrá el Reporte…"), la aclaración de la
 * zona vacía, la nota de la caja cargada, cómo se cuentan las filas y qué decir
 * cuando dos archivos traen filas idénticas. Lo que la ficha no declara cae a
 * un texto genérico, nunca a uno de otro tipo.
 */
export function multiCopyFor(fileType) {
  return { ...MULTI_COPY_DEFAULT, ...(FILE_TYPES[fileType]?.multiCopy || {}) };
}

/**
 * Función de auto-detección de columnas, o `null` si este tipo no tiene.
 * Todas aceptan `(headers, catalogRows)`; las que no usan el catálogo ignoran
 * el segundo argumento, así que el llamador puede pasarlo siempre.
 */
export function autoDetectFor(fileType) {
  return FILE_TYPES[fileType]?.autoDetect || null;
}

/** De un mapeo auto-detectado, las claves que hay que mostrarle al analista antes de usarlas. */
export function dudosasFor(fileType, headers, mapping, catalogRows) {
  return FILE_TYPES[fileType]?.dudosas?.(headers, mapping, catalogRows) || [];
}

/** Las palabras que desmienten a la sigla de este tipo. */
export function siglasAjenasFor(fileType) {
  return FILE_TYPES[fileType]?.siglasAjenas || [];
}

/** Qué reporte es, para saber si dos casilleros piden el mismo archivo. */
export function reporteDe(fileType) {
  return FILE_TYPES[fileType]?.reporte || fileType;
}

/** ¿El nombre es de un reporte conocido que no está entre los `tipos` que se piden? */
export function esDeOtroReporte(fileName, tipos) {
  const dicen = (siglas) => siglas.length > 0 && nameMatchesSiglas(fileName, siglas);
  return Object.keys(FILE_TYPES).some(t => !tipos.includes(t) && dicen(siglasFuertesFor(t)) && !dicen(siglasAjenasFor(t)));
}

/** Las siglas que alcanzan solas para saber a qué casillero va un archivo. */
export function siglasFuertesFor(fileType) {
  const debiles = FILE_TYPES[fileType]?.siglasDebiles || [];
  return siglasFor(fileType).filter(s => !debiles.includes(s));
}

/**
 * Grupos de columnas que se piden en el Paso 2, filtrados por qué controles
 * están seleccionados.
 *
 * @param {string} fileType
 * @param {Set<string>} activos  ids de `requiredBy` presentes en la corrida
 * @param {object} [opts]
 * @param {boolean} [opts.soloGateados]  sólo los grupos atados a un control
 *        (excluye los `requiredBy: null`). Es lo que mira el gate de avance;
 *        el panel los quiere todos. Ver la nota en la ficha de tab_control.
 */
export function extraFieldGroupsFor(fileType, activos, { soloGateados = false } = {}) {
  const groups = FILE_TYPES[fileType]?.extraFieldGroups || [];
  return groups.filter(g => (g.requiredBy
    ? activos.has(g.requiredBy)
    : !soloGateados));
}

/** CODIGO del catálogo → clave del tabExtraConfig, para la auto-detección. */
export function conceptCodeToKeyFor(fileType) {
  return FILE_TYPES[fileType]?.conceptCodeToKey || {};
}

/** Texto de la zona de drop. Cae a `label` salvo donde ya divergía. */
export function dropLabelFor(fileType) {
  return FILE_TYPES[fileType]?.dropLabel || fileTypeLabel(fileType);
}

/** Aclaración extra en la zona de drop ('' si no tiene). */
export function dropHintFor(fileType) {
  return FILE_TYPES[fileType]?.dropHint || '';
}

/** Siglas con las que se reconoce este archivo por su nombre (`[]` = no se chequea). */
export function siglasFor(fileType) {
  return FILE_TYPES[fileType]?.siglas || [];
}

/**
 * ¿El nombre del archivo trae alguna de las siglas de su tipo?
 *
 * Devuelve `true` también cuando **no hay contra qué chequear** (el tipo no
 * declara siglas, o no llegó nombre): sin evidencia no se afirma nada. Es el
 * mismo criterio conservador que `checkColumnType()` — un aviso que salta de
 * más se ignora a la tercera vez y deja de proteger.
 *
 * El match es por palabra, no por substring: `'NR'` tiene que aparecer como
 * `Marval_NR_2026-08.xlsx` y no adentro de `ENERO`. Se ignoran mayúsculas,
 * acentos y con qué se separan las palabras (`_`, `-`, espacio, punto), porque
 * eso cambia de cliente en cliente y no es lo que se está mirando.
 *
 * **Nunca bloquea nada** (D-036): lo único que hace un `false` es pintar el
 * aviso "no parece un X" con la salida "Usarlo igual".
 *
 * @param {string} fileName
 * @param {string[]} siglas
 */
export function nameMatchesSiglas(fileName, siglas) {
  if (!Array.isArray(siglas) || siglas.length === 0) return true;
  const name = normalizarNombre(fileName);
  if (!name) return true;
  const palabras = ` ${name} `;
  return siglas.some(s => {
    const sigla = normalizarNombre(s);
    return sigla !== '' && palabras.includes(` ${sigla} `);
  });
}

/** Mayúsculas, sin acentos y con un solo espacio entre palabras. */
function normalizarNombre(texto) {
  return String(texto ?? '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();
}

// ── Qué archivos acepta la zona de drop (`extensions`) ───────────────────────
// El default es Excel porque es el caso de todas las fichas menos una (el CSV
// del reporte Oxbow). Lo que la ficha no declara cae acá y no a un texto
// cableado en `fileUpload.js`.

const EXTENSIONES_EXCEL = ['.xlsx', '.xls'];

/** Las extensiones que acepta este tipo, en minúscula y con el punto. */
export function extensionsFor(fileType) {
  const ext = FILE_TYPES[fileType]?.extensions;
  return Array.isArray(ext) && ext.length > 0 ? ext : EXTENSIONES_EXCEL;
}

const AUTOR_DE_LA_APP = 'H&A Controles Nómina';
/** Como los bajan Brutos, GS Pers y NR. Un «(1)» es del navegador. */
const NOMBRE_DE_LA_APP = /^(Brutos|GsPers|NR)_(Reporte|Control)_\d{6}( ?\(\d+\))?\.xlsx?$/i;

/** ¿Es un .xlsx o un .xls de verdad? Los que son HTML o XML no los armó la app, y para mirarles el autor habría que leerlos enteros. */
const esExcelPorDentro = (arrayBuffer) => {
  const [a, b] = new Uint8Array(arrayBuffer.slice(0, 2));
  return (a === 0x50 && b === 0x4b) || (a === 0xd0 && b === 0xcf);
};

/**
 * ¿El archivo lo armó la propia app? Cargarlo como el reporte del cliente compara el Tabulado consigo mismo y da verde (D-184).
 * Lo dice el autor que la app deja escrito adentro. El nombre solo es una sospecha: un reporte real puede llamarse parecido.
 *
 * @returns {'autor'|'nombre'|null} `null` también donde se pide justamente uno de la app (`aceptaDeLaApp`)
 */
export function loArmoLaApp(fileType, fileName, arrayBuffer) {
  if (FILE_TYPES[fileType]?.aceptaDeLaApp || !extensionsFor(fileType).includes('.xlsx')) return null;
  try {
    if (esExcelPorDentro(arrayBuffer) && leerLibro(arrayBuffer, { type: 'array', bookProps: true }).Props?.Author === AUTOR_DE_LA_APP) return 'autor';
  } catch { /* si no se puede abrir, lo dice el lector */ }
  return NOMBRE_DE_LA_APP.test(String(fileName ?? '')) ? 'nombre' : null;
}

/** ¿El archivo tiene una de las extensiones del tipo? (por nombre, como siempre) */
export function isAcceptedFile(fileType, file) {
  if (!file?.name) return false;
  const name = String(file.name).toLowerCase();
  return extensionsFor(fileType).some(ext => name.endsWith(ext));
}

/**
 * Cómo se nombra el formato del tipo en los textos de la zona de drop:
 *   accept — el atributo del `<input type="file">`
 *   hint   — lo que va después de "o hacé clic para buscarlo —"
 *   noun   — "«x» no es <noun>"
 *   elegir — "Elegí <elegir>"
 *   corto  — "No se pudo leer el <corto>"
 * Para Excel los textos son los de siempre, palabra por palabra.
 */
export function fileFormatFor(fileType) {
  const exts = extensionsFor(fileType);
  const esExcel = exts.every(e => EXTENSIONES_EXCEL.includes(e));
  if (esExcel) {
    return { accept: exts.join(','), hint: '.xlsx', noun: 'un Excel (.xlsx)', elegir: 'un archivo Excel', corto: 'Excel' };
  }
  const lista = exts.join(' o ');
  return { accept: exts.join(','), hint: exts.join(' / '), noun: `un archivo ${lista}`, elegir: `un archivo ${lista}`, corto: 'archivo' };
}

/** ¿Muestra el selector de apellido/nombre en una columna o en dos? */
export function hasNameMapping(fileType) {
  return FILE_TYPES[fileType]?.nameMapping === true;
}

/** La línea que acompaña al nombre del archivo ya cargado ("N registros"). */
export function metaLineFor(fileType, parseMetadata) {
  const meta = FILE_TYPES[fileType]?.meta;
  return meta ? meta(parseMetadata) : metaLegajosConceptos(parseMetadata);
}

export function detectHeadersFor(fileType, arrayBuffer) {
  const detect = FILE_TYPES[fileType]?.detectHeaders;
  if (!detect) throw new Error(`Tipo de archivo desconocido: "${fileType}".`);
  return detect(arrayBuffer);
}

export function parseFor(fileType, arrayBuffer, mapping) {
  const parse = FILE_TYPES[fileType]?.parse;
  if (!parse) throw new Error(`Tipo de archivo desconocido: "${fileType}".`);
  return parse(arrayBuffer, mapping);
}
