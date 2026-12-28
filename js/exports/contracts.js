// contracts.js — Fuente única de qué columnas exporta cada control y de qué
// clave de mapeo sale cada una. La obligatoriedad de un campo de ENTRADA se
// DERIVA de estos contratos (ver blocksProgress() acá abajo, consumido por
// js/ui/fileUpload.js, y pendingTabRequirements() en js/ui/controlsWizard.js)
// — no se declara dos veces.
//
// Ver specs/contrato-export.md para el porqué y el plan completo por pasos
// (D-041, D-043, D-045, D-046, D-047 y D-051 en DECISIONS.md).
//
// Tres reglas que no se deducen leyendo:
//   1. **El contrato es un PISO, nunca un techo** — puede agregar obligación
//      sobre el `required` de FIELD_DEFS, nunca sacarla (ver blocksProgress()).
//   2. Los contratos migrados a un writer declaran también su layout
//      (`width`/`groups`/`headerRows`); los de `SIN_WRITER_POR_DISENO`
//      (hoy sólo `acreditaciones_reporte` — D-051) declaran sólo semántica.
//      Declarar layout que nadie lee es una segunda fuente de verdad que se
//      desincroniza en silencio, y hay un assert en tests/exportContracts.test.js
//      que lo impide en los dos sentidos.
//   3. **Todo contrato está en `CON_WRITER` o en `SIN_WRITER_POR_DISENO`**, los
//      dos declarados más abajo: no hay un tercer estado silencioso (D-051). El
//      que va a mano se verifica igual contra su contrato, en
//      tests/exportSinWriterConformidad.test.js.

import { NR_CONCEPTS } from '../controls/nr.js';
import { COLS } from '../controls/rendVsTabu.js';
import { GTN_COLUMNS } from './gtnGsmaLayout.js';

/** 'precio' → 'Precio', para armar las claves rPrecio/cPrecio/dPrecio. */
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Cuánto pesa una columna para quien recibe el archivo.
 *   CLAVE       — sin esto el archivo no sirve (ej. ID_EMPLEADO). El parser
 *                 mismo corta con error; NO admite omisión declarada.
 *   OBLIGATORIA — el destino la espera. Bloquea el avance, pero admite
 *                 omisión declarada y visible (`OMITIDO`, acá abajo, con su
 *                 toggle ⊘ en el panel del Paso 2 y en las dos superficies de
 *                 carga de fileUpload.js) para el cliente que genuinamente no
 *                 tiene esa columna — es la resolución de la tensión con D-036.
 *   OPCIONAL    — si no está, se informa en resultados y listo (D-036). No
 *                 bloquea nada.
 */
export const NECESSITY = {
  CLAVE:       'clave',
  OBLIGATORIA: 'obligatoria',
  OPCIONAL:    'opcional',
};

/**
 * Layout de la hoja cuando una columna OBLIGATORIA/OPCIONAL no se resolvió.
 *   'fijo' — el encabezado sale SIEMPRE, con la celda vacía (decisión de
 *            Willy, 2026-08-12: "que salga vacía"). Es la única política;
 *            no hay un layout 'variable' — se documenta el nombre para dejar
 *            explícito que fue una decisión y no un default.
 */
export const LAYOUT_FIJO = 'fijo';

// Las 2 claves que Willy pidió dejar como están el 2026-08-12 ("no lo sé,
// dejalo como está"): no se suben de OPCIONAL a OBLIGATORIA en ningún
// contrato, aunque el resto del análisis lo sugiera. Confirmarlo con Willy
// antes de subirlas — no antes.
const NO_TOCAR_TODAVIA = new Set(['apellidoNombreColumn', 'puestoColumn']);

// Colores compartidos por los 3 contratos "Controlar" (Paso 4b) — eran 3
// copias idénticas del mismo hex, una por control, antes de existir un lugar
// único de dónde salieran. `writeGroupedContractSheet` (js/exports/contractSheet.js)
// es quien los consume vía `contract.groups`.
const CYAN_HDR  = 'FFC7ECF6';
const CYAN_BG   = 'FFE6F8FB';
const LILAC_HDR = 'FFE6DCF4';
const LILAC_BG  = 'FFF4EFFA';
const GRAY_HDR  = 'FFE8E8E8';
const INDEM_HDR = 'FFD4EDDA';
const INDEM_BG  = 'FFEAF5EE';
const OTROS_HDR = 'FFFFE4CC';
const OTROS_BG  = 'FFFFEFE0';
const CTRL_HDR  = 'FFA9D08E';
const CTRL_BG   = 'FFE2EFDA';

/**
 * @typedef {object} ExportColumn
 * @property {string}   label      encabezado literal del archivo entregado
 * @property {string}   key        propiedad de la fila que devuelve run()
 * @property {string[]} from       claves de mapeo, en orden de precedencia
 *                                 (D-039) — [] si la columna es derivada
 *                                 (se calcula, no sale de ningún archivo)
 * @property {string}   necessity  uno de NECESSITY.*
 * @property {'txt'|'num'|'date'} type  cómo se formatea (alineación + `numFmt`
 *                                 en el xlsx) y, desde `typeOfKey()`, qué se
 *                                 espera en la columna de origen. `'date'` se
 *                                 formatea igual que `'txt'` (sólo `'num'` tiene
 *                                 caso especial en `contractSheet.js`): existe
 *                                 para que la pantalla pueda avisar "acá va una
 *                                 fecha" sin que ningún módulo tenga su propia
 *                                 lista. Obligatorio en toda columna — un
 *                                 contrato que se olvida declararlo es
 *                                 exactamente el default silencioso ("sale
 *                                 mal alineado y nada avisa") que este diseño
 *                                 existe para evitar; lo hace cumplir
 *                                 `tests/exportContracts.test.js`.
 * @property {number}  [width]    ancho de columna en el xlsx (unidades de
 *                                 Excel). Si falta, `writeContractSheet`/
 *                                 `writeGroupedContractSheet` caen a un default.
 * @property {string}  [group]    id de `contract.groups` — coloca la columna
 *                                 dentro de ese grupo (encabezado agrupado y/o
 *                                 fondo de dato compartido). Sin esto, la
 *                                 columna no pertenece a ningún grupo.
 * @property {boolean} [diffHighlight] esta columna es una diferencia: si el
 *                                 valor supera el monto de la corrida
 *                                 (`opts.tolerance` del writer), sale en
 *                                 negrita y rojo.
 * @property {'left'|'center'|'right'} [dataAlign] override de la alineación
 *                                 horizontal en la fila de datos (default:
 *                                 'right' si `type:'num'`, si no ninguna).
 * @property {boolean} [numFmt]   `false` saca el formato moneda de una columna
 *                                 `type:'num'` (ej. NR "# Difs": es un conteo,
 *                                 no un importe).
 * @property {boolean} [spacer]   columna deliberadamente sin encabezado ni
 *                                 estilo — la columna A vacía heredada del
 *                                 layout de Meta4 en el Reporte NR. `label`
 *                                 puede quedar `''` sólo en estas columnas.
 */

/**
 * @typedef {object} ExportColumnGroup
 * @property {string} [label]     texto del encabezado agrupado (fila 1 cuando
 *                                 `headerRows:2`). Sin esto, el grupo sólo
 *                                 aporta color — no hay merge de encabezado
 *                                 (caso de NR, `headerRows:1`).
 * @property {string} headerColor ARGB del encabezado (fila agrupada, o cada
 *                                 columna individual si `headerRows:1`).
 * @property {string} [dataColor] ARGB de fondo en la fila de datos. Sin esto,
 *                                 la celda de datos queda sin relleno (ej. el
 *                                 grupo "Valores Tabulado" de Brutos/GS Pers).
 */

/**
 * @typedef {object} ExportContract
 * @property {string}        exportId
 * @property {string}        sheet
 * @property {'fijo'}        layout
 * @property {'payroll'|'finanzas'} audience  D-020: 'finanzas' no puede
 *                                            llevar columnas de dotación/HR.
 * @property {1|2}           [headerRows]  filas de encabezado — 1 (default) o
 *                                 2 (encabezado agrupado con merges, sólo lo
 *                                 usa `writeGroupedContractSheet`).
 * @property {Object<string,ExportColumnGroup>} [groups] grupos de columnas,
 *                                 sólo los consume `writeGroupedContractSheet`.
 * @property {ExportColumn[]} columns
 */

// ── Brutos ────────────────────────────────────────────────────────────────────

/** Los que están en un solo archivo no traen resta: sin esta columna, en el Excel eran una fila con celdas vacías y no
 * se sabía de qué lado faltaba. La llena el módulo con `faltaEn(row)`; vacía si el empleado está en los dos. */
const FALTA_EN = {
  label: 'Falta en', key: 'faltaEn', width: 20, from: [], necessity: NECESSITY.OPCIONAL, type: 'txt',
};

/** Modo Controlar: comparación fija de 10 columnas, sin `cols.has*` — ya se
 * comporta como layout:'fijo' por construcción (nombre/legajo siempre se
 * emiten, aunque nombre pueda venir vacío). Encabezado de dos filas —
 * migrado a `writeGroupedContractSheet` en el Paso 4b. */
const brutosControlar = {
  exportId: 'brutos', sheet: 'Control de Brutos', layout: LAYOUT_FIJO, audience: 'payroll',
  headerRows: 2,
  groups: {
    salBase: { label: 'Salario Base',    headerColor: CYAN_HDR,  dataColor: CYAN_BG },
    acfa:    { label: 'A Cta Fut Aumen', headerColor: LILAC_HDR, dataColor: LILAC_BG },
    tab:     { label: 'Valores Tabulado', headerColor: GRAY_HDR }, // sin dataColor: sin fondo en los datos
  },
  columns: [
    { label: 'Legajo',              key: 'legajo',         width: 12, from: ['legajoColumn'], fromFile: 'brutos_file',         necessity: NECESSITY.CLAVE,       type: 'txt' },
    { label: 'Apellido y Nombre',   key: 'nombre',         width: 28, from: ['apellidoNombreColumn'], fromFile: 'tab_control', necessity: NECESSITY.OPCIONAL,    type: 'txt' },
    FALTA_EN,
    { label: 'SAL_BASE',            key: 'salBase',        width: 18, from: ['salBaseColumn'], fromFile: 'brutos_file',        necessity: NECESSITY.OBLIGATORIA, type: 'num', group: 'salBase' },
    { label: 'CTRL SALARIO BASE',   key: 'ctrlSalBase',    width: 22, from: [],                       necessity: NECESSITY.OBLIGATORIA, type: 'num', group: 'salBase', diffHighlight: true },
    { label: 'A_CTA_FUT_AUMEN',     key: 'aCuFutAumen',    width: 20, from: ['aCuFutAumenColumn'], fromFile: 'brutos_file',    necessity: NECESSITY.OBLIGATORIA, type: 'num', group: 'acfa' },
    { label: 'CTRL A_CTA_FUT_AUMEN', key: 'ctrlACuFutAumen', width: 24, from: [],                     necessity: NECESSITY.OBLIGATORIA, type: 'num', group: 'acfa', diffHighlight: true },
    { label: 'Legajo (Tab)',        key: 'legajo',         width: 12, from: ['empleadoColumn'], fromFile: 'tab_control',       necessity: NECESSITY.CLAVE,       type: 'txt', group: 'tab' },
    { label: 'SAL_BASE (Tab)',      key: 'tabValSal',      width: 18, from: ['tabSalBaseColumn'], fromFile: 'tab_control',     necessity: NECESSITY.OBLIGATORIA, type: 'num', group: 'tab' },
    { label: 'A_CTA_FUT (Tab)',     key: 'tabValAcu',      width: 18, from: ['tabACuFutAumenColumn'], fromFile: 'tab_control', necessity: NECESSITY.OBLIGATORIA, type: 'num', group: 'tab' },
  ],
};

/** Modo Generar Reporte: migrado a `writeContractSheet` (Paso 4a) — antes usaba
 * `cols.has*` y la columna DESAPARECÍA si la clave de origen no estaba mapeada
 * (10 columnas en vez de 11). Ahora layout:'fijo': el encabezado sale siempre,
 * la celda va vacía. Anchos = los que ya tenía el `.xlsx` a mano. */
const brutosReporte = {
  exportId: 'brutos_reporte', sheet: 'Reporte de Brutos', layout: LAYOUT_FIJO, audience: 'payroll',
  columns: [
    { label: 'FECHA_INI',      key: 'fecIni',      from: [],                                      necessity: NECESSITY.OBLIGATORIA, type: 'txt', width: 14 },
    { label: 'FECHA_FIN',      key: 'fecFin',      from: [],                                      necessity: NECESSITY.OBLIGATORIA, type: 'txt', width: 14 },
    { label: 'ID_EMPLEADO',    key: 'legajo',      from: ['empleadoColumn'], fromFile: 'tab_control',                       necessity: NECESSITY.CLAVE,       type: 'txt', width: 12 },
    { label: 'NOMBRE',         key: 'nombre',      from: ['tabNombreColumn', 'apellidoNombreColumn'], fromFile: 'tab_control', necessity: NECESSITY.OPCIONAL, type: 'txt', width: 22 },
    { label: 'APELLIDO_1',     key: 'apellido1',   from: ['tabApellido1Column'], fromFile: 'tab_control',                   necessity: NECESSITY.OPCIONAL,    type: 'txt', width: 22 },
    { label: 'FECHA_ALTA',     key: 'fecAlta',     from: ['tabFecAltaColumn'], fromFile: 'tab_control',                     necessity: NECESSITY.OPCIONAL,    type: 'date', width: 14 },
    { label: 'FECHA_BAJA',     key: 'fecBaja',     from: ['tabFecBajaColumn'], fromFile: 'tab_control',                     necessity: NECESSITY.OPCIONAL,    type: 'date', width: 14 },
    { label: 'FEC_PAGO',       key: 'fecPago',     from: ['tabFecPagoColumn'], fromFile: 'tab_control',                     necessity: NECESSITY.OPCIONAL,    type: 'date', width: 14 },
    { label: 'SAL_BASE',       key: 'salBase',     from: ['tabSalBaseColumn'], fromFile: 'tab_control',                     necessity: NECESSITY.OBLIGATORIA, type: 'num', width: 18 },
    { label: 'A_CTA_FUT_AUMEN', key: 'aCuFutAumen', from: ['tabACuFutAumenColumn'], fromFile: 'tab_control',                necessity: NECESSITY.OBLIGATORIA, type: 'num', width: 20 },
    { label: 'N_PUESTO',       key: 'puesto',      from: ['puestoColumn'], fromFile: 'tab_control',                         necessity: NECESSITY.OPCIONAL,    type: 'txt', width: 14 },
  ],
};

// ── GS Pers ───────────────────────────────────────────────────────────────────

/** Encabezado de dos filas — migrado a `writeGroupedContractSheet` en el Paso 4b. */
const gsPersControlar = {
  exportId: 'gs_pers', sheet: 'Control GS Pers', layout: LAYOUT_FIJO, audience: 'payroll',
  headerRows: 2,
  groups: {
    gtos: { label: 'GTOS_PERSONALES', headerColor: CYAN_HDR,  dataColor: CYAN_BG },
    dto:  { label: 'DTO_COCHERA',     headerColor: LILAC_HDR, dataColor: LILAC_BG },
    tab:  { label: 'Valores Tabulado', headerColor: GRAY_HDR },
  },
  columns: [
    { label: 'Legajo',               key: 'legajo',   width: 12, from: ['legajoColumn'], fromFile: 'gs_pers_file',           necessity: NECESSITY.CLAVE,       type: 'txt' },
    FALTA_EN,
    { label: 'GTOS_PERSONALES',      key: 'gtos',     width: 20, from: ['gtosPersonalesColumn'], fromFile: 'gs_pers_file',   necessity: NECESSITY.OBLIGATORIA, type: 'num', group: 'gtos' },
    { label: 'CTRL GTOS_PERSONALES', key: 'ctrlGtos', width: 24, from: [],                         necessity: NECESSITY.OBLIGATORIA, type: 'num', group: 'gtos', diffHighlight: true },
    { label: 'DTO_COCHERA',          key: 'dto',      width: 18, from: ['dtoCocheraColumn'], fromFile: 'gs_pers_file',       necessity: NECESSITY.OBLIGATORIA, type: 'num', group: 'dto' },
    { label: 'CTRL DTO_COCHERA',     key: 'ctrlDto',  width: 22, from: [],                         necessity: NECESSITY.OBLIGATORIA, type: 'num', group: 'dto', diffHighlight: true },
    { label: 'Legajo',               key: 'legajo',   width: 12, from: ['empleadoColumn'], fromFile: 'tab_control',         necessity: NECESSITY.CLAVE,       type: 'txt', group: 'tab' },
    { label: 'GTOS_PERS (Tab)',      key: 'tabValGtos', width: 22, from: ['tabGtosPersonalesColumn'], fromFile: 'tab_control', necessity: NECESSITY.OBLIGATORIA, type: 'num', group: 'tab' },
    { label: 'DTO_COCHERA (Tab)',    key: 'tabValDto', width: 22, from: ['tabDtoCocheraColumn'], fromFile: 'tab_control',    necessity: NECESSITY.OBLIGATORIA, type: 'num', group: 'tab' },
  ],
};

/** Migrado a `writeContractSheet` (Paso 4a) — mismo motivo que Brutos. */
const gsPersReporte = {
  exportId: 'gs_pers_reporte', sheet: 'Reporte GS Pers', layout: LAYOUT_FIJO, audience: 'payroll',
  columns: [
    { label: 'FECHA_INI',         key: 'fecIni',    from: [],                                      necessity: NECESSITY.OBLIGATORIA, type: 'txt', width: 14 },
    { label: 'FECHA_FIN',         key: 'fecFin',    from: [],                                      necessity: NECESSITY.OBLIGATORIA, type: 'txt', width: 14 },
    { label: 'ID_EMPLEADO',       key: 'legajo',    from: ['empleadoColumn'], fromFile: 'tab_control',                       necessity: NECESSITY.CLAVE,       type: 'txt', width: 12 },
    { label: 'NOMBRE',            key: 'nombre',    from: ['tabNombreColumn', 'apellidoNombreColumn'], fromFile: 'tab_control', necessity: NECESSITY.OPCIONAL, type: 'txt', width: 22 },
    { label: 'APELLIDO_1',        key: 'apellido1', from: ['tabApellido1Column'], fromFile: 'tab_control',                   necessity: NECESSITY.OPCIONAL,    type: 'txt', width: 22 },
    { label: 'FEC_PAG',           key: 'fecPago',   from: ['tabFecPagoColumn'], fromFile: 'tab_control',                     necessity: NECESSITY.OPCIONAL,    type: 'date', width: 14 },
    { label: 'FECHA_ALTA',        key: 'fecAlta',   from: ['tabFecAltaColumn'], fromFile: 'tab_control',                     necessity: NECESSITY.OPCIONAL,    type: 'date', width: 14 },
    { label: 'ID_CENTRO_COSTO',   key: 'idCC',      from: ['idCCColumn'], fromFile: 'tab_control',                           necessity: NECESSITY.OPCIONAL,    type: 'txt', width: 16 },
    { label: 'GTOS_PERSONALES',   key: 'gtos',      from: ['tabGtosPersonalesColumn'], fromFile: 'tab_control',              necessity: NECESSITY.OBLIGATORIA, type: 'num', width: 18 },
    { label: 'DTO_COCHERA',       key: 'dto',       from: ['tabDtoCocheraColumn'], fromFile: 'tab_control',                  necessity: NECESSITY.OBLIGATORIA, type: 'num', width: 18 },
    { label: 'N_CENTRO_COSTO',    key: 'nCC',       from: ['ccColumn'], fromFile: 'tab_control',                             necessity: NECESSITY.OPCIONAL,    type: 'txt', width: 22 },
  ],
};

// ── NR ────────────────────────────────────────────────────────────────────────
// Derivado de NR_CONCEPTS (js/controls/nr.js) — no se repite la lista de 18
// conceptos en un segundo lugar. Cada concepto se lee de DOS mapeos según el
// modo: el archivo NR (`nrKey`) en modo Controlar, el Tabulado (`tabKey`) en
// los dos modos.

const nrConceptColumn = (c, key, fromFile, extra = {}) => ({
  label: c.label, key: c.key, from: [key], fromFile, necessity: NECESSITY.OBLIGATORIA, type: 'num', ...extra,
});

// Grupos de color del modo Reporte: cada concepto NR se pinta según `c.group`
// ('indem'/'otros'). El modo Controlar ya no los usa — sus 54 columnas se
// agrupan por bloque (Reporte / Tabulado / CTRL), que es lo que hace legible el
// cruce; el concepto queda en el encabezado de la segunda fila.
const NR_CONCEPT_GROUPS = {
  indem: { headerColor: INDEM_HDR, dataColor: INDEM_BG },
  otros: { headerColor: OTROS_HDR, dataColor: OTROS_BG },
};

/** Los tres bloques de 18 columnas del modo Controlar: lo que trae el archivo
 * de NR, lo que trae el Tabulado y el CTRL. Encabezado de dos filas (el nombre
 * del bloque mergeado arriba, el concepto abajo) — así el analista ve de dónde
 * sale cada número y la fórmula del CTRL se lee sola. */
const NR_BLOQUES = {
  nrFile: { label: 'Reporte de NR',        headerColor: CYAN_HDR,  dataColor: CYAN_BG },
  tab:    { label: 'Tabulado',             headerColor: LILAC_HDR, dataColor: LILAC_BG },
  ctrl:   { label: 'CTRL (Tab − Reporte)', headerColor: CTRL_HDR,  dataColor: CTRL_BG },
};

/** Modo Controlar. Antes salían sólo Legajo + `# Difs` + las 18 diferencias
 * como número plano: el cruce que hizo la app no se podía rehacer en el Excel
 * (pedido de Willy, 2026-09-03 — "tienen que verse los cruces que hace entre
 * celdas"). Ahora salen los DOS lados y el CTRL va como fórmula
 * `=<Tabulado>-<Reporte>` apuntando a las celdas de la misma fila, igual que el
 * Control de Brutos muestra SAL_BASE y SAL_BASE (Tab) uno al lado del otro.
 * Las fórmulas las arma `js/controls/nr.js`, que es quien conoce el número de
 * fila real. */
const nrControlar = {
  exportId: 'nr', sheet: 'Control NR', layout: LAYOUT_FIJO, audience: 'payroll',
  headerRows: 2,
  groups: NR_BLOQUES,
  columns: [
    { label: 'Legajo', key: 'legajo', width: 12, from: ['legajoColumn'], fromFile: 'nr_file', necessity: NECESSITY.CLAVE,       type: 'txt' },
    { label: '# Difs', key: 'difs',   width: 10, from: [],                necessity: NECESSITY.OBLIGATORIA, type: 'num',
      diffHighlight: true, dataAlign: 'center', numFmt: false },
    FALTA_EN,
    ...NR_CONCEPTS.map(c => ({ ...nrConceptColumn(c, c.nrKey,  'nr_file'),     key: `nr_${c.key}`,  width: 16, group: 'nrFile' })),
    ...NR_CONCEPTS.map(c => ({ ...nrConceptColumn(c, c.tabKey, 'tab_control'), key: `tab_${c.key}`, width: 16, group: 'tab' })),
    ...NR_CONCEPTS.map(c => ({
      label: c.label, key: c.key, width: 16, from: [], necessity: NECESSITY.OBLIGATORIA,
      type: 'num', group: 'ctrl', diffHighlight: true,
    })),
  ],
};

// NR Reporte ya emite las 18 columnas siempre (no tiene el bug de `cols.has*`
// que Brutos/GS Pers sí tenían) — no necesita el fix de comportamiento de
// Paso 4a. Mismo encabezado de una fila coloreado por grupo que NR Controlar,
// más una columna A vacía (separador heredado del layout de Meta4) y sin
// `diffHighlight` — es un reporte, no hay `ctrl` que resaltar. Migrado a
// `writeGroupedContractSheet` en el Paso 4b.
const nrReporte = {
  exportId: 'nr_reporte', sheet: 'Reporte NR', layout: LAYOUT_FIJO, audience: 'payroll',
  headerRows: 1,
  groups: NR_CONCEPT_GROUPS,
  columns: [
    { label: '', key: '__blank__', width: 4, from: [], necessity: NECESSITY.OPCIONAL, type: 'txt', spacer: true },
    { label: 'ID_EMPLEADO',     key: 'legajo',          width: 12, from: ['empleadoColumn'], fromFile: 'tab_control',  necessity: NECESSITY.CLAVE,    type: 'txt' },
    { label: 'NOMBRE',          key: 'nombre',          width: 22, from: ['tabNombreColumn', 'apellidoNombreColumn'], fromFile: 'tab_control', necessity: NECESSITY.OPCIONAL, type: 'txt' },
    { label: 'APELLIDO_1',      key: 'apellido1',       width: 22, from: ['tabApellido1Column'], fromFile: 'tab_control', necessity: NECESSITY.OPCIONAL, type: 'txt' },
    { label: 'FECHA_ALTA',      key: 'fecAlta',         width: 14, from: ['tabFecAltaColumn'], fromFile: 'tab_control',  necessity: NECESSITY.OPCIONAL, type: 'date' },
    { label: 'FECHA_BAJA',      key: 'fecBaja',         width: 14, from: ['tabFecBajaColumn'], fromFile: 'tab_control',  necessity: NECESSITY.OPCIONAL, type: 'date' },
    { label: 'FEC_PAGO',        key: 'fecPago',         width: 14, from: ['tabFecPagoColumn'], fromFile: 'tab_control',  necessity: NECESSITY.OPCIONAL, type: 'date' },
    { label: 'ID_CENTRO_TRAB',  key: 'idCentroTrab',    width: 16, from: ['tabIdCentroTrabColumn'], fromFile: 'tab_control', necessity: NECESSITY.OPCIONAL, type: 'txt' },
    { label: 'ID_CATEGORIA',    key: 'idCategoria',     width: 16, from: ['tabIdCategoriaColumn'], fromFile: 'tab_control',  necessity: NECESSITY.OPCIONAL, type: 'txt' },
    ...NR_CONCEPTS.map(c => ({ ...nrConceptColumn(c, c.tabKey, 'tab_control'), width: 16, group: c.group })),
  ],
};

// ── Rendimiento (Paso 6) ─────────────────────────────────────────────────────
// Las tres pantallas de Rendimiento comparten las categorías y sus etiquetas
// (RETIROS no está en Rend vs Asiento, D-127): se derivan de `COLS` (js/controls/rendVsTabu.js) en vez de
// repetirlas acá, igual que NR deriva sus 18 conceptos de `NR_CONCEPTS`.
//
// De qué columna del Reporte de Rendimiento sale cada categoría. Es
// conocimiento de contrato ("esta columna del export se alimenta de esta clave
// de mapeo"), por eso vive acá y no en el módulo del control.
const REND_CAT_KEY = {
  precio:   'precioColumn',
  estimulo: 'estimuloColumn',
  retiros:  'retirosColumn',
  cargas:   'cargasColumn',
  provMes:  'provMesColumn',
  provCcss: 'provCcssColumn',
  fal:      'falColumn',
  total:    'costoTotalColumn',
};

// `precioColumn` y `ccNameColumn` son las dos únicas `required: true` de
// `FIELD_DEFS.rend_file`; el resto de las categorías son opcionales ahí y el
// contrato no las sube (subirlas a OBLIGATORIA no bloquearía nada hoy —ver
// `blocksProgress`— pero declararía una expectativa que el archivo real de
// varios clientes no cumple).
const rendCatNecessity = key =>
  key === 'precio' ? NECESSITY.OBLIGATORIA : NECESSITY.OPCIONAL;

// Rend vs Tabulado/Asiento/x EE migraron a `writeGroupedContractSheet` (ver
// "Lo que falta para migrar los writers del Paso 6" en specs/contrato-export.md
// — la fila de TOTAL y las filas atenuadas que les faltaban al writer ya están).
// Las 3 comparten las mismas 6 categorías (label + colores) de `COLS`, así que
// el grupo de cada categoría se arma una sola vez acá.
const REND_CAT_GROUPS = Object.fromEntries(
  COLS.map(c => [c.key, { label: c.label, headerColor: c.xlHdr, dataColor: c.xlBg }]),
);

/** Rend vs Tabulado: CC + 3 columnas por categoría (Rend · Tab · CTRL). */
const rendVsTabuControlar = {
  exportId: 'rend_vs_tabu', sheet: 'Rend vs Tabulado', layout: LAYOUT_FIJO, audience: 'payroll',
  headerRows: 2,
  groups: {
    // `meta` no tiene `label`: no se mergea nada en la fila 1 (CC/Centro de
    // Costo ya se mergean solos, verticalmente, por no tener grupo-con-label)
    // — sólo aporta el gris propio de Rendimiento (distinto del gris genérico
    // de `contractSheet.js`) para esas dos columnas.
    meta: { headerColor: 'FFE0E0E0' },
    ...REND_CAT_GROUPS,
  },
  columns: [
    { label: 'CC',              key: 'ccCode', width: 10, from: ['ccCodeColumn'], fromFile: 'rend_file', necessity: NECESSITY.OPCIONAL,    type: 'txt', group: 'meta' },
    { label: 'Centro de Costo', key: 'ccName', width: 30, from: ['ccNameColumn'], fromFile: 'rend_file', necessity: NECESSITY.OBLIGATORIA, type: 'txt', group: 'meta' },
    ...COLS.flatMap(c => [
      { label: 'Rend',            key: c.rKey, width: 18, from: [REND_CAT_KEY[c.key]], fromFile: 'rend_file', necessity: rendCatNecessity(c.key), type: 'num', group: c.key },
      // El lado Tabulado se calcula por CÓDIGO de concepto (js/controls/tabCodes.js),
      // no sale de una columna mapeada — por eso `from: []`.
      { label: 'Tab',             key: c.tKey, width: 18, from: [], necessity: NECESSITY.OBLIGATORIA, type: 'num', group: c.key },
      { label: 'CTRL\nTab−Rend',  key: c.dKey, width: 18, from: [], necessity: NECESSITY.OBLIGATORIA, type: 'num', group: c.key, diffHighlight: true },
    ]),
  ],
};

/** Rend vs Asiento: mismo molde, pero el 2º lado es CONTA (Contabilidad Desglosada). */
const rendVsAsientoControlar = {
  exportId: 'rend_vs_asiento', sheet: 'Resumen', layout: LAYOUT_FIJO, audience: 'payroll',
  headerRows: 2,
  groups: {
    meta: { headerColor: 'FFE0E0E0' },
    ...REND_CAT_GROUPS,
  },
  columns: [
    { label: 'Código CC',       key: 'ccCode', width: 10, from: ['ccCodeColumn'], fromFile: 'rend_file', necessity: NECESSITY.OPCIONAL,    type: 'txt', group: 'meta' },
    { label: 'Centro de Costo', key: 'ccName', width: 30, from: ['ccNameColumn'], fromFile: 'rend_file', necessity: NECESSITY.OBLIGATORIA, type: 'txt', group: 'meta' },
    // `rKey`/`dKey` son idénticos en los dos módulos; el del medio es el que
    // cambia (`tKey` en Rend vs Tabulado, `cKey` acá), así que se arma.
    // El sub-encabezado real del .xlsx lleva el período ("Rend abr26") — un
    // dato de la corrida, no del contrato — así que estos labels ('Rend'/
    // 'CONTA'/'CTRL…') son el default de `writeGroupedContractSheet` (CSV,
    // pantalla) y el módulo pasa `opts.headerLabel` para el .xlsx real.
    // El FAL trae CONTA y CTRL sólo en la fila de TOTAL (D-218).
    ...COLS.filter(c => c.key !== 'retiros').flatMap(c => [
      { label: 'Rend',             key: c.rKey,           width: 18, from: [REND_CAT_KEY[c.key]], fromFile: 'rend_file', necessity: rendCatNecessity(c.key), type: 'num', group: c.key },
      // CONTA se clasifica por CUENTA_CONTAB / ID_CONCEPTO según `rvaConfig`,
      // no por una columna mapeada (`FIELD_DEFS.conta_file` no declara ninguna).
      { label: 'CONTA',            key: `c${cap(c.key)}`, width: 18, from: [], necessity: NECESSITY.OBLIGATORIA, type: 'num', group: c.key },
      { label: 'CTRL\nCONTA−Rend', key: c.dKey,           width: 18, from: [], necessity: NECESSITY.OBLIGATORIA, type: 'num', group: c.key, diffHighlight: true },
    ]),
  ],
};

/** Rend x EE: una fila por legajo — Costo Total del reporte vs. el calculado del Tabulado. */
const rendXEeControlar = {
  exportId: 'rend_x_ee', sheet: 'Rendimiento x EE', layout: LAYOUT_FIJO, audience: 'payroll',
  headerRows: 1,
  groups: {
    meta:      { headerColor: 'FFE0E0E0' },                      // Legajo / Nombre / COSTO TOTAL (Reporte): sin fondo de dato
    precio:    REND_CAT_GROUPS.precio,
    estimulo:  REND_CAT_GROUPS.estimulo,
    retiros:   REND_CAT_GROUPS.retiros,
    cargas:    REND_CAT_GROUPS.cargas,
    provMes:   REND_CAT_GROUPS.provMes,
    provCcss:  REND_CAT_GROUPS.provCcss,
    fal:       REND_CAT_GROUPS.fal,
    calcTotal: { headerColor: 'FFDCDCDC', dataColor: 'FFF2F2F2' },
    dif:       { headerColor: 'FFA9D08E', dataColor: 'FFE2EFDA' },
  },
  columns: [
    { label: 'Legajo', key: 'legajo', width: 10, from: ['legajoColumn'], fromFile: 'costo_total_file',         necessity: NECESSITY.CLAVE,    type: 'txt', group: 'meta' },
    { label: 'Nombre', key: 'nombre', width: 30, from: ['apellidoNombreColumn'], fromFile: 'tab_control', necessity: NECESSITY.OPCIONAL, type: 'txt', group: 'meta' },
    { label: 'COSTO TOTAL (Reporte)', key: 'repTotal', width: 18, from: ['costoTotalColumn'], fromFile: 'costo_total_file', necessity: NECESSITY.OBLIGATORIA, type: 'num', group: 'meta' },
    // Las categorías salen del Tabulado por código de concepto, igual que en
    // Rend vs Tabulado — ninguna sale de una columna mapeada.
    ...COLS.filter(c => c.key !== 'total').map(c => ({
      label: c.label, key: c.key, width: 18, from: [], necessity: NECESSITY.OBLIGATORIA, type: 'num', group: c.key,
    })),
    { label: 'COSTO TOTAL (Calculado)',   key: 'calcTotal', width: 18, from: [], necessity: NECESSITY.OBLIGATORIA, type: 'num', group: 'calcTotal' },
    { label: 'Dif (Reporte − Calculado)', key: 'dif',       width: 18, from: [], necessity: NECESSITY.OBLIGATORIA, type: 'num', group: 'dif', diffHighlight: true },
  ],
};

// ── EE x CATEG (Paso 6) ──────────────────────────────────────────────────────
// Dos hojas con el MISMO molde de 4 columnas; lo único que cambia es por qué
// campo agrupa (y de qué par de claves sale ese campo: una del Reporte de
// Categorías y otra del Tabulado). Migrado a `writeContractSheet` — el "Dif."
// y la fila TOTAL siguen siendo fórmulas (`=B2-C2`/`SUM(...)`, más auditable
// para el cliente que un valor cacheado a mano): el módulo las arma con el
// número de fila real y se las pasa al writer como `{ formula, result }`, que
// viaja tal cual a la celda igual que cualquier otro valor.
const catDistribucion = (exportId, sheet, label, from) => ({
  exportId, sheet, layout: LAYOUT_FIJO, audience: 'payroll',
  columns: [
    { label,                key: 'key',      width: 32, from,     fromFile: 'cat_empleados', necessity: NECESSITY.OBLIGATORIA, type: 'txt' },
    // Conteos de empleados, no importes: `numFmt:false` saca el formato
    // moneda que `writeContractSheet` pone por default a toda columna `num`
    // (mismo mecanismo que usa NR para su "# Difs").
    { label: 'Rep. Categ.', key: 'catCount', width: 14, from: [], necessity: NECESSITY.OBLIGATORIA, type: 'num', numFmt: false },
    { label: 'Tabulado',    key: 'tabCount', width: 14, from: [], necessity: NECESSITY.OBLIGATORIA, type: 'num', numFmt: false },
    { label: 'Dif.',        key: 'diff',     width: 10, from: [], necessity: NECESSITY.OBLIGATORIA, type: 'num', numFmt: false, diffHighlight: true },
  ],
});

// ── Variación entre quincenas (POP · Axton) ──────────────────────────────────
// Las 11 columnas del reporte que recibe **HR** del cliente (no Finanzas): por
// eso lleva altas, bajas y variaciones además del neto — es información de HR
// para HR. El criterio de D-020 corre al revés en este contrato y por eso es
// `audience: 'payroll'`: lo que no puede llevar datos de HR es un entregable de
// Finanzas, como Acreditaciones acá abajo.
//
// `from: []` en TODAS las columnas: ninguna sale de una clave que el analista
// mapee. Las dos de valor hora se DERIVAN (importe ÷ cantidad del concepto de
// horas normales, de cada Tabulado) y el resto sale de columnas que el parser
// del Tabulado de Axton resuelve por nombre, sin pantalla de mapeo.
//
// `Variación %` va como TEXTO y no como número a propósito: cuando el valor hora
// de la quincena anterior es 0 no hay porcentaje que calcular y la celda dice
// `s/base`. Un 100% ahí sería un número plausible y equivocado.
const popVariaciones = {
  exportId: 'pop_variaciones', sheet: 'Variaciones', layout: LAYOUT_FIJO, audience: 'payroll',
  columns: [
    { label: 'Legajo',            key: 'legajo',     width: 10, from: [], necessity: NECESSITY.CLAVE,       type: 'txt' },
    { label: 'Apellido y Nombre', key: 'nombre',     width: 34, from: [], necessity: NECESSITY.OBLIGATORIA, type: 'txt' },
    { label: 'VH anterior',       key: 'vhAnterior', width: 14, from: [], necessity: NECESSITY.OBLIGATORIA, type: 'num' },
    { label: 'VH actual',         key: 'vhActual',   width: 14, from: [], necessity: NECESSITY.OBLIGATORIA, type: 'num' },
    { label: 'MOD',               key: 'mod',        width: 8,  from: [], necessity: NECESSITY.OBLIGATORIA, type: 'txt', dataAlign: 'center' },
    { label: 'Variación $',       key: 'dif',        width: 14, from: [], necessity: NECESSITY.OBLIGATORIA, type: 'num', diffHighlight: true },
    { label: 'Variación %',       key: 'pctLabel',   width: 13, from: [], necessity: NECESSITY.OBLIGATORIA, type: 'txt', dataAlign: 'right' },
    { label: 'MOD CBU',           key: 'modCbu',     width: 10, from: [], necessity: NECESSITY.OBLIGATORIA, type: 'txt', dataAlign: 'center' },
    { label: 'Alta',              key: 'alta',       width: 8,  from: [], necessity: NECESSITY.OBLIGATORIA, type: 'txt', dataAlign: 'center' },
    { label: 'Baja',              key: 'baja',       width: 8,  from: [], necessity: NECESSITY.OBLIGATORIA, type: 'txt', dataAlign: 'center' },
    { label: 'Neto',              key: 'neto',       width: 16, from: [], necessity: NECESSITY.OBLIGATORIA, type: 'num' },
  ],
};

// ── Acreditaciones (Paso 6) ──────────────────────────────────────────────────
// **El primer contrato `audience: 'finanzas'`** (D-020) — los otros dos son las
// solapas planas del asiento de FINADIET, más abajo: este .xlsx lo recibe
// Finanzas/tesorería del cliente, no el equipo de Payroll, así que lleva sólo
// lo necesario para pagar. Que la lista de columnas esté acá y no repartida en
// el módulo es lo que hace que D-020 se pueda verificar como assert en vez de
// como comentario — ver `tests/exportContracts.test.js`.
//
// Es el layout de cada hoja de detalle (una por acreditación real). La hoja
// CONTROL que las lista y cierra contra el archivo de origen no se modela acá:
// es una hoja de cierre con fórmulas entre hojas, no una tabla de datos.
//
// **Escribe su .xlsx a mano, por diseño y no por deuda (D-051).** Es el primer
// habitante de `SIN_WRITER_POR_DISENO` (`tests/exportContracts.test.js`): el
// motivo es la FORMA de la hoja, y son 6 cosas que `writeContractSheet` no
// describe, cada una con este único consumidor —
//   1. una fila de TÍTULO **antes** del encabezado (nombre de la lista + total,
//      para no bajar 200 filas a buscarlo), con celdas en las columnas 1/3/4 y
//      un `'Total'` que no es la etiqueta de ninguna columna;
//   2. el nombre de cada hoja se calcula en la corrida (ver `sheetNaming`);
//   3. `numFmt` por columna como string: CUIT y CBU van como TEXTO (`'@'`) —
//      el CBU tiene 22 dígitos y ceros a la izquierda, como número Excel lo
//      pasa a notación científica y se pierde — y Fecha va con formato de fecha
//      sobre un serial de Excel. El writer sólo sabe apagar el formato numérico
//      (`numFmt: false`), no fijar uno;
//   4. una fila en blanco antes del TOTAL;
//   5. el TOTAL sin borde superior (el del writer lo pone en las numéricas);
//   6. `autoFilter` sobre la fila de encabezado.
//
// Lo que NO es un motivo, aunque D-047 lo listara como tal: las fórmulas ENTRE
// hojas (`'Nombre lista'!D1`). Viven todas en la hoja CONTROL, que no tiene
// contrato ni lo va a tener (bloque de título, dos layouts según
// `splitByEmpresa`, filas de cierre). Dentro de una hoja de detalle la fórmula
// es `SUM(D3:D<n>)`, misma hoja, y desde D-047 eso viaja tal cual en
// `row[c.key]` sin que el writer tenga que saber nada.
//
// Que vaya a mano NO lo deja sin verificar, y eso es lo que cambió en D-051:
// `tests/exportSinWriterConformidad.test.js` arma el workbook de verdad y
// comprueba que cada hoja de detalle emita EXACTAMENTE estas columnas, en este
// orden, y ninguna más. Sin eso, el assert de D-020 de más abajo probaba algo
// sobre esta lista y nada sobre el archivo que se descarga.
const acreditacionesReporte = {
  exportId: 'acreditaciones_reporte',
  // `sheetNaming: 'runtime'` — `sheet` describe la FORMA de la hoja, no un
  // nombre que aparezca en el archivo: las hojas reales se llaman
  // `01 SUELDOS 30-04`, una por acreditación. Declararlo es lo que evita que
  // esta entrada sea la "mentira en la fuente única" que dejó afuera a
  // `variaciones`/`acumuladores` (ver "Los 2 que no se declaran, y por qué").
  sheet: 'Detalle de acreditación', sheetNaming: 'runtime',
  layout: LAYOUT_FIJO, audience: 'finanzas',
  columns: [
    { label: 'Legajo',             key: 'legajo', from: [], necessity: NECESSITY.CLAVE,       type: 'txt' },
    { label: 'Apellido y Nombre',  key: 'nombre', from: [], necessity: NECESSITY.OBLIGATORIA, type: 'txt' },
    { label: 'CUIT',               key: 'cuit',   from: [], necessity: NECESSITY.OBLIGATORIA, type: 'txt' },
    { label: 'Neto',               key: 'neto',   from: [], necessity: NECESSITY.OBLIGATORIA, type: 'num' },
    { label: 'Fecha Acreditacion', key: 'fecha',  from: [], necessity: NECESSITY.OBLIGATORIA, type: 'txt' },
    { label: 'Banco',              key: 'banco',  from: [], necessity: NECESSITY.OBLIGATORIA, type: 'txt' },
    { label: 'CBU',                key: 'cbu',    from: [], necessity: NECESSITY.OBLIGATORIA, type: 'txt' },
  ],
};

// ── GSMA · GTN (Gross to Net) desde el Tabulado de Axton ──────────────────────
//
// La tabla del GTN: las 42 columnas de la fila 4 (las del GTN de Meta4 + la
// columna Recognition Award), en orden. Sale de `GTN_COLUMNS` del layout, que es
// la fuente única de la forma del archivo: el contrato no la copia, la describe.
//
// **Escribe su .xlsx a mano, por diseño y no por deuda** (`SIN_WRITER_POR_DISENO`):
// es el layout que GSMA recibe desde Meta4 y no lo elige el writer. Lo que
// `writeContractSheet` no describe, con este único consumidor:
//   1. siete filas antes de la tabla (título, fecha del período, rótulos de
//      bloque) y cuatro DESPUÉS del encabezado que no son datos (Local Language,
//      Element Code, GL Account, Currency);
//   2. fórmulas por fila (sueldo USD = anual/13,3, Gross Pay, deducciones, Net
//      Pay, Net Pay on Payslips, Employer Total costs, TOTAL COST) y una fila de
//      totales con SUM por columna, todo armado según la cantidad de empleados;
//   3. la detracción fija 3 filas debajo de los totales y el cuadro de
//      autorización a la derecha de la tabla (AW1:BB10) con el tipo de cambio;
//   4. columnas que van vacías y columnas que van en 0 cuando no hay importe,
//      igual que Meta4;
//   5. celdas en amarillo con comentario para lo que el analista completa a mano.
//
// `audience: 'payroll'`: lo recibe GSMA como informe de payroll (lleva nombres,
// Employee Number y sueldos), no es un archivo de pago para Finanzas.
//
// Que vaya a mano no lo deja sin verificar: `tests/exportSinWriterConformidad.test.js`
// arma el libro y comprueba que la fila 4 sean EXACTAMENTE estas columnas, que
// ninguna fila de la tabla escriba más allá de TOTAL COST y que a la derecha
// sólo esté el cuadro.
const gtnGsma = {
  exportId: 'gtn_gsma',
  sheet: 'GSMA',
  layout: LAYOUT_FIJO, audience: 'payroll',
  columns: GTN_COLUMNS.map(c => ({
    // La columna sin título a la derecha de Income Tax: en Meta4 no tiene celda
    // en la fila 4, así que su rótulo es vacío a propósito (`spacer`).
    label: c.header === null ? '' : c.header,
    ...(c.header === null ? { spacer: true } : {}),
    key: c.key,
    from: [],
    necessity: NECESSITY.OBLIGATORIA,
    type: c.kind === 'id' ? 'txt' : 'num',
  })),
};

// ── FINADIET · Asiento de Remuneraciones ──────────────────────────────────────
//
// Las DOS solapas planas del asiento, sobre `writeContractSheet` desde que
// entraron (D-046) — mismo writer al que se migraron los otros 4 del Paso 6
// (D-047). La tercera
// solapa, ASIENTO, no tiene contrato a propósito: no es una tabla plana — lleva
// un encabezado con mes y fecha, una fila de título por centro de costo y por
// categoría, y un TOTAL al pie. `writeContractSheet` describe hojas de
// "encabezado + N filas iguales", y forzar esa forma acá sería más maquinaria de
// la que el caso necesita (el mismo criterio con el que el Paso 4b se dejó
// separado del 4a).
//
// `audience: 'finanzas'`: el archivo lo recibe Contaduría de FINADIET, no el
// equipo de Payroll. Por eso no lleva NADA de HR — ni legajo, ni nombre de
// empleado, ni dotación (D-020). Un asiento contable se lee por cuenta y por
// concepto de liquidación; el empleado no aparece en ningún lado, y esto es lo
// que lo hace cumplir en el único lugar que emite las columnas.
//
// La fila TOTAL viaja como una fila más de `rows` (con 'TOTAL' en la columna de
// concepto) y no como un `addRow` aparte: `writeContractSheet` es el único lugar
// que escribe filas de un export con contrato (D-043), así que el total entra
// por la misma puerta que el resto.

const finadietAsientoColumns = () => ([
  { label: 'Código de cuenta', key: 'cuenta',   from: [],                     necessity: NECESSITY.OBLIGATORIA, type: 'txt', width: 18 },
  { label: 'Concepto',         key: 'concepto', from: ['conceptoColumn'], fromFile: 'asiento_conceptos_file',     necessity: NECESSITY.OPCIONAL,    type: 'txt', width: 45 },
  { label: 'Cód. concepto',    key: 'nro',      from: ['nroConceptoColumn'], fromFile: 'asiento_conceptos_file',  necessity: NECESSITY.OPCIONAL,    type: 'txt', width: 14 },
  { label: 'Suma DEBE',        key: 'debe',     from: [],                     necessity: NECESSITY.OBLIGATORIA, type: 'num', width: 18 },
  { label: 'Suma HABER',       key: 'haber',    from: [],                     necessity: NECESSITY.OBLIGATORIA, type: 'num', width: 18 },
]);

/** Cuenta CON prefijo de centro de costo (o `100.` si es Patrimonial). */
const finadietAsientoPorCentro = {
  exportId: 'finadiet_asiento_cc', sheet: 'Ctas Cbles CENTRO COSTO',
  layout: LAYOUT_FIJO, audience: 'finanzas',
  columns: finadietAsientoColumns(),
};

/** La misma tabla con el código de cuenta limpio, sin prefijo. */
const finadietAsientoGral = {
  exportId: 'finadiet_asiento_gral', sheet: 'Cuentas Contables GRAL',
  layout: LAYOUT_FIJO, audience: 'finanzas',
  columns: finadietAsientoColumns(),
};

// ── COTY · Contabilidad Desglosada + Asiento ─────────────────────────────────
//
// Los dos archivos que genera el control (ver `js/controls/contaDesglosada.js`).
// Los dos nacen sobre `writeContractSheet`: son tablas planas de "encabezado + N
// filas iguales" con una fila de TOTAL, que es exactamente lo que el writer
// describe.
//
// **Eran tres.** La "Desglosada con Código" existía porque la desglosada no
// llevaba el número de cuenta; desde que Contaduría del cliente lo pidió al lado
// del nombre (D-095) la desglosada lo lleva, y la segunda tabla sería idéntica.
//
// **`from: []` en todas las columnas**: el reporte "Totales de Concepto" es de
// formato fijo y sus columnas se resuelven por nombre de encabezado dentro del
// parser, así que no hay clave de mapeo que el analista confirme y de la que
// derivar obligatoriedad (mismo caso que Acreditaciones y que el asiento de
// FINADIET).

/** `audience: 'payroll'`: la desglosada lleva legajo y fecha de ingreso, que es
 * información de HR, y por eso no pasa por el filtro de un entregable de
 * Finanzas (D-020). La recibe **Contaduría del cliente**, que es quien pidió
 * estas columnas, y Willy confirmó que la fecha de ingreso se queda: es el mismo
 * archivo que el cliente venía recibiendo (D-095). El asiento, más abajo, sí es
 * `finanzas` y no lleva ni legajo. */
const contaDesglosadaColumns = () => ([
  { label: 'Legajo',          key: 'legajo',       from: [], necessity: NECESSITY.CLAVE,       type: 'txt', width: 10 },
  { label: 'Ingreso',         key: 'ingreso',      from: [], necessity: NECESSITY.OPCIONAL,    type: 'txt', width: 12, dataAlign: 'center' },
  { label: 'Nro',             key: 'nro',          from: [], necessity: NECESSITY.OBLIGATORIA, type: 'txt', width: 10 },
  // El número con el que el concepto salía de Meta4, el sistema anterior del
  // cliente (D-095). Va como texto: hay códigos de Meta4 que terminan en letra.
  // OPCIONAL porque sale de la tabla de equivalencias del Paso 2 y un concepto
  // que la tabla no traduce sale con la celda vacía y avisado, nunca con un
  // número deducido por parecido.
  { label: 'Nro Meta4',       key: 'nro_meta4',    from: [], necessity: NECESSITY.OPCIONAL,    type: 'txt', width: 12 },
  { label: 'Concepto',        key: 'concepto',     from: [], necessity: NECESSITY.OBLIGATORIA, type: 'txt', width: 45 },
  { label: 'Importe',         key: 'importe',      from: [], necessity: NECESSITY.OBLIGATORIA, type: 'num', width: 16 },
  // El centro de costo va como texto y no como número: en algunos clientes trae
  // ceros a la izquierda, y como número Excel se los come.
  { label: 'Centro de Costo', key: 'centro_costo', from: [], necessity: NECESSITY.OPCIONAL,    type: 'txt', width: 14, dataAlign: 'center' },
  // El número de cuenta ANTES del nombre, como en el asiento: es el orden en el
  // que lo lee Contaduría. OPCIONAL porque sin el "Reporte de Cuentas de
  // Redefinición" del cliente no hay código que poner y la columna sale vacía.
  { label: 'Nro Cuenta',      key: 'codigo',       from: [], necessity: NECESSITY.OPCIONAL,    type: 'txt', width: 14 },
  { label: 'Cuenta',          key: 'cuenta',       from: [], necessity: NECESSITY.OBLIGATORIA, type: 'txt', width: 40 },
  { label: 'DEBE_HABER',      key: 'debe_haber',   from: [], necessity: NECESSITY.OBLIGATORIA, type: 'txt', width: 12, dataAlign: 'center' },
  { label: 'DEBE',            key: 'debe',         from: [], necessity: NECESSITY.OBLIGATORIA, type: 'num', width: 18 },
  { label: 'HABER',           key: 'haber',        from: [], necessity: NECESSITY.OBLIGATORIA, type: 'num', width: 18 },
]);

const contaDesglosada = {
  exportId: 'conta_desglosada', sheet: 'Contabilidad Desglosada',
  layout: LAYOUT_FIJO, audience: 'payroll',
  columns: contaDesglosadaColumns(),
};

/** `audience: 'finanzas'`: el asiento lo recibe Contaduría del cliente, así que
 * no lleva NADA de HR — ni legajo, ni nombre de empleado, ni fecha de ingreso
 * (D-020). Un asiento se lee por cuenta contable y centro de costo. */
const contaAsiento = {
  exportId: 'conta_asiento', sheet: 'Asiento Contable',
  layout: LAYOUT_FIJO, audience: 'finanzas',
  columns: [
    { label: 'Nro Cuenta',       key: 'nro',          from: [], necessity: NECESSITY.OBLIGATORIA, type: 'txt', width: 16 },
    { label: 'Nombre de cuenta', key: 'cuenta',       from: [], necessity: NECESSITY.OBLIGATORIA, type: 'txt', width: 45 },
    { label: 'Centro de costo',  key: 'centro_costo', from: [], necessity: NECESSITY.OPCIONAL,    type: 'txt', width: 14, dataAlign: 'center' },
    { label: 'DEBE',             key: 'debe',         from: [], necessity: NECESSITY.OBLIGATORIA, type: 'num', width: 18 },
    { label: 'HABER',            key: 'haber',        from: [], necessity: NECESSITY.OBLIGATORIA, type: 'num', width: 18 },
    { label: 'NETO DEBE',        key: 'neto_debe',    from: [], necessity: NECESSITY.OBLIGATORIA, type: 'num', width: 18 },
    { label: 'NETO HABER',       key: 'neto_haber',   from: [], necessity: NECESSITY.OBLIGATORIA, type: 'num', width: 18 },
  ],
};

/** Marval · Neteo del asiento. Las siete columnas del asiento que Marval ya
 * recibe (la tabla dinámica de hoy), con la fila "Total general" al final.
 * `audience: 'payroll'` y no `'finanzas'`: la dimensión (ID_CONTA) lleva el
 * legajo en su 7mo tramo, porque así la arma Marval — mismo caso que la
 * Contabilidad Desglosada de COTY, que también llega a Contaduría con legajo. */
const neteoAsientoMarval = {
  exportId: 'neteo_asiento_marval', sheet: 'Asiento neteado',
  layout: LAYOUT_FIJO, audience: 'payroll',
  columns: [
    { label: 'CUENTA_CONTAB',     key: 'cuenta_contab',     from: [], necessity: NECESSITY.OBLIGATORIA, type: 'txt', width: 16 },
    { label: 'N_CUENTA_CONTABLE', key: 'n_cuenta_contable', from: [], necessity: NECESSITY.OBLIGATORIA, type: 'txt', width: 36 },
    { label: 'ID_CONTA',          key: 'id_conta',          from: [], necessity: NECESSITY.OBLIGATORIA, type: 'txt', width: 44 },
    { label: 'ID_CENTRO_COSTO',   key: 'id_centro_costo',   from: [], necessity: NECESSITY.OBLIGATORIA, type: 'txt', width: 16 },
    { label: 'NOMBRE2',           key: 'nombre2',           from: [], necessity: NECESSITY.OBLIGATORIA, type: 'txt', width: 32 },
    { label: 'Suma de DEBE',      key: 'debe',              from: [], necessity: NECESSITY.OBLIGATORIA, type: 'num', width: 18 },
    { label: 'Suma de HABER',     key: 'haber',             from: [], necessity: NECESSITY.OBLIGATORIA, type: 'num', width: 18 },
  ],
};

// ── PIANO · Asiento Piano ─────────────────────────────────────────────────────
//
// El asiento mensual de sueldos con el layout que Piano ya recibe
// (`asiento_piano_MM-AAAA.xlsx`) y las tres hojas del respaldo del analista. Ver
// `js/controls/pianoAsiento.js` y `specs/asiento-piano.md`. `from: []` en todas:
// el "Totales de Concepto" es de formato fijo y se resuelve por encabezado en el
// parser (mismo caso que la Contabilidad Desglosada de COTY).
//
// Los encabezados son los del asiento de referencia del cliente, en mayúsculas y
// con "C COSTO" con espacio: así los lee su sistema contable.

/** `audience: 'finanzas'`: lo recibe Contaduría de Piano. Ni legajo ni nombre:
 * función y departamento son la imputación contable de cada línea, no datos de
 * un empleado (D-020). */
const pianoAsiento = {
  exportId: 'piano_asiento', sheet: 'Asiento',
  layout: LAYOUT_FIJO, audience: 'finanzas',
  columns: [
    { label: 'CUENTA',         key: 'cuenta',         from: [], necessity: NECESSITY.OBLIGATORIA, type: 'txt', width: 12 },
    { label: 'NOMBRE_CUENTA',  key: 'nombre_cuenta',  from: [], necessity: NECESSITY.OBLIGATORIA, type: 'txt', width: 40 },
    { label: 'C COSTO',        key: 'centro_costo',   from: [], necessity: NECESSITY.OBLIGATORIA, type: 'txt', width: 10, dataAlign: 'center' },
    { label: 'ID_FU',          key: 'id_fu',          from: [], necessity: NECESSITY.OBLIGATORIA, type: 'txt', width: 8,  dataAlign: 'center' },
    { label: 'NOMBRE_FUNCION', key: 'nombre_funcion', from: [], necessity: NECESSITY.OBLIGATORIA, type: 'txt', width: 28 },
    { label: 'DEPTO',          key: 'depto',          from: [], necessity: NECESSITY.OPCIONAL,    type: 'txt', width: 8,  dataAlign: 'center' },
    { label: 'NOMBRE_DEPTO',   key: 'nombre_depto',   from: [], necessity: NECESSITY.OPCIONAL,    type: 'txt', width: 28 },
    { label: 'DEBE',           key: 'debe',           from: [], necessity: NECESSITY.OBLIGATORIA, type: 'num', width: 18 },
    { label: 'HABER',          key: 'haber',          from: [], necessity: NECESSITY.OBLIGATORIA, type: 'num', width: 18 },
  ],
};

/** Respaldo: cada movimiento del Totales que entró, con su lado y su línea. Lleva
 * legajo, así que es `payroll` y no sale del equipo. */
const pianoDetalle = {
  exportId: 'piano_detalle', sheet: 'Detalle',
  layout: LAYOUT_FIJO, audience: 'payroll',
  columns: [
    { label: 'Legajo',         key: 'legajo',         from: [], necessity: NECESSITY.CLAVE,       type: 'txt', width: 10 },
    { label: 'Nro',            key: 'nro',            from: [], necessity: NECESSITY.OBLIGATORIA, type: 'txt', width: 8 },
    { label: 'Concepto',       key: 'concepto',       from: [], necessity: NECESSITY.OBLIGATORIA, type: 'txt', width: 36 },
    { label: 'Liquidación',    key: 'liquidacion',    from: [], necessity: NECESSITY.OPCIONAL,    type: 'txt', width: 24 },
    { label: 'Lado',           key: 'lado',           from: [], necessity: NECESSITY.OBLIGATORIA, type: 'txt', width: 8, dataAlign: 'center' },
    { label: 'CUENTA',         key: 'cuenta',         from: [], necessity: NECESSITY.OBLIGATORIA, type: 'txt', width: 12 },
    { label: 'NOMBRE_CUENTA',  key: 'nombre_cuenta',  from: [], necessity: NECESSITY.OBLIGATORIA, type: 'txt', width: 36 },
    { label: 'C COSTO',        key: 'c_costo',        from: [], necessity: NECESSITY.OBLIGATORIA, type: 'txt', width: 10, dataAlign: 'center' },
    { label: 'ID_FU',          key: 'id_fu',          from: [], necessity: NECESSITY.OBLIGATORIA, type: 'txt', width: 8, dataAlign: 'center' },
    { label: 'NOMBRE_FUNCION', key: 'nombre_funcion', from: [], necessity: NECESSITY.OBLIGATORIA, type: 'txt', width: 28 },
    { label: 'DEPTO',          key: 'depto',          from: [], necessity: NECESSITY.OPCIONAL,    type: 'txt', width: 8, dataAlign: 'center' },
    { label: 'NOMBRE_DEPTO',   key: 'nombre_depto',   from: [], necessity: NECESSITY.OPCIONAL,    type: 'txt', width: 28 },
    { label: 'Importe',        key: 'importe',        from: [], necessity: NECESSITY.OBLIGATORIA, type: 'num', width: 16 },
  ],
};

/** Respaldo: las filas del Totales que no entraron al asiento, con el motivo. */
const pianoExcluidas = {
  exportId: 'piano_excluidas', sheet: 'Excluidas',
  layout: LAYOUT_FIJO, audience: 'payroll',
  columns: [
    { label: 'Legajo',        key: 'legajo',       from: [], necessity: NECESSITY.CLAVE,       type: 'txt', width: 10 },
    { label: 'Nro',           key: 'nro',          from: [], necessity: NECESSITY.OBLIGATORIA, type: 'txt', width: 8 },
    { label: 'Concepto',      key: 'concepto',     from: [], necessity: NECESSITY.OBLIGATORIA, type: 'txt', width: 36 },
    { label: 'Liquidación',   key: 'liquidacion',  from: [], necessity: NECESSITY.OPCIONAL,    type: 'txt', width: 24 },
    { label: 'Cuenta Debe',   key: 'cuenta_debe',  from: [], necessity: NECESSITY.OPCIONAL,    type: 'txt', width: 32 },
    { label: 'Codigo Debe',   key: 'codigo_debe',  from: [], necessity: NECESSITY.OPCIONAL,    type: 'txt', width: 12 },
    { label: 'Cuenta Haber',  key: 'cuenta_haber', from: [], necessity: NECESSITY.OPCIONAL,    type: 'txt', width: 32 },
    { label: 'Codigo Haber',  key: 'codigo_haber', from: [], necessity: NECESSITY.OPCIONAL,    type: 'txt', width: 12 },
    { label: 'Importe',       key: 'importe',      from: [], necessity: NECESSITY.OPCIONAL,    type: 'num', width: 16 },
    { label: 'Motivo',        key: 'motivo',       from: [], necessity: NECESSITY.OBLIGATORIA, type: 'txt', width: 30 },
  ],
};

/** Respaldo: los avisos del Resumen, en texto plano. */
const pianoObservaciones = {
  exportId: 'piano_observaciones', sheet: 'Observaciones',
  layout: LAYOUT_FIJO, audience: 'payroll',
  columns: [
    { label: 'Nivel',   key: 'nivel',   from: [], necessity: NECESSITY.OBLIGATORIA, type: 'txt', width: 10 },
    { label: 'Aviso',   key: 'titulo',  from: [], necessity: NECESSITY.OBLIGATORIA, type: 'txt', width: 60 },
    { label: 'Detalle', key: 'detalle', from: [], necessity: NECESSITY.OPCIONAL,    type: 'txt', width: 60 },
  ],
};

export const EXPORT_CONTRACTS = {
  brutos:           brutosControlar,
  brutos_reporte:   brutosReporte,
  gs_pers:          gsPersControlar,
  gs_pers_reporte:  gsPersReporte,
  nr:               nrControlar,
  nr_reporte:       nrReporte,
  // Paso 6
  rend_vs_tabu:     rendVsTabuControlar,
  rend_vs_asiento:  rendVsAsientoControlar,
  rend_x_ee:        rendXEeControlar,
  cat_x_empleados_puesto: catDistribucion('cat_x_empleados_puesto', 'Por Puesto', 'Puesto', ['puestoColumn']),
  // `from` es sólo la clave del Reporte de Categorías: el Tabulado agrupa por
  // `ccColumn`, que ya está contratada como OPCIONAL por gs_pers_reporte y
  // tiene otra necesidad (opcional en el Tabulado, `required` en el Reporte).
  // Listar las dos bajo una sola `necessity` afirmaría de una lo que vale para
  // la otra.
  cat_x_empleados_cc:     catDistribucion('cat_x_empleados_cc', 'Por Centro de Costo', 'Centro de Costo', ['centroCostoColumn']),
  acreditaciones_reporte: acreditacionesReporte,
  pop_variaciones:        popVariaciones,
  // Asiento de FINADIET: los dos únicos del Paso 6 que ya salen por
  // `writeContractSheet`, así que declaran también su layout (D-046).
  finadiet_asiento_cc:    finadietAsientoPorCentro,
  finadiet_asiento_gral:  finadietAsientoGral,
  // COTY · Contabilidad Desglosada + Asiento
  conta_desglosada:        contaDesglosada,
  conta_asiento:           contaAsiento,
  // Marval · Neteo del asiento
  neteo_asiento_marval:    neteoAsientoMarval,
  // PIANO · Asiento Piano (el asiento y las tres hojas del respaldo)
  piano_asiento:           pianoAsiento,
  piano_detalle:           pianoDetalle,
  piano_excluidas:         pianoExcluidas,
  piano_observaciones:     pianoObservaciones,
  // GSMA · GTN desde el Tabulado de Axton (a mano, por diseño)
  gtn_gsma:                gtnGsma,
};

// ── Cómo se escribe cada export: por el writer, o a mano por diseño (D-051) ───
//
// Los dos grupos **particionan** `EXPORT_CONTRACTS`: cada contrato tiene que
// estar en exactamente uno, y `tests/exportContracts.test.js` lo hace cumplir.
// Antes esto no era una partición — `CON_WRITER` vivía en el test y todo lo
// demás caía en un `else` con el mensaje "sin writer **todavía**", así que un
// contrato nuevo que se olvidara del writer pasaba el test **en silencio**,
// indistinguible de una excepción deliberada.

/**
 * Los que salen por `writeContractSheet`/`writeGroupedContractSheet`. Estos
 * declaran también su layout (`width`, y `groups`/`headerRows` si van agrupados)
 * porque hay un consumidor que lo lee.
 */
export const CON_WRITER = [
  // Pasos 4a y 4b
  'brutos_reporte', 'gs_pers_reporte', 'brutos', 'gs_pers', 'nr', 'nr_reporte',
  // Las dos solapas planas del asiento de FINADIET nacieron sobre
  // `writeContractSheet` (D-046), así que entran acá desde el primer día.
  'finadiet_asiento_cc', 'finadiet_asiento_gral',
  // Los 4 del Paso 6 que entraron limpio en el writer (D-047).
  'rend_vs_tabu', 'rend_vs_asiento', 'rend_x_ee',
  'cat_x_empleados_puesto', 'cat_x_empleados_cc',
  // Una hoja, 11 columnas planas, sin grupos ni fila de TOTAL: nació sobre
  // `writeContractSheet` y no necesita nada que el writer no tenga.
  'pop_variaciones',
  // Los 2 de la Contabilidad Desglosada: tablas planas con fila de TOTAL, todo
  // lo que el writer ya sabe hacer.
  'conta_desglosada', 'conta_asiento',
  // El asiento neteado de Marval: una tabla plana con fila de "Total general".
  // El formato contable de los importes se le pone después, sobre la hoja que
  // devuelve el writer (ver `escribirAsientoNeteado`).
  'neteo_asiento_marval',
  // Asiento Piano: cuatro tablas planas, la del asiento con su fila de totales.
  'piano_asiento', 'piano_detalle', 'piano_excluidas', 'piano_observaciones',
];

/**
 * Los que arman su `.xlsx` **a mano, por diseño y no por deuda** — con el motivo
 * escrito, porque "todavía no" afirmaba una intención de migrar que en estos
 * casos no existe.
 *
 * **Se espera que la población crezca:** la forma de un entregable la elige el
 * destinatario, no el writer. Para sumar uno hacen falta dos cosas, y la segunda
 * es la que impide que "a mano" derive en "sin verificar":
 *
 *   1. la entrada acá, con un motivo concreto (qué capacidad falta y por qué no
 *      vale la pena sumarla al writer para un solo consumidor);
 *   2. su caso en `tests/exportSinWriterConformidad.test.js`, que arma el
 *      workbook de verdad y comprueba que las hojas del contrato emitan
 *      EXACTAMENTE sus columnas y ninguna más.
 *
 * Sin (2), el assert de D-020 de `FINANZAS_ALLOWED_KEYS` prueba algo sobre esta
 * lista de columnas y **nada** sobre el archivo que se descarga.
 */
export const SIN_WRITER_POR_DISENO = {
  acreditaciones_reporte:
    'Fila de TÍTULO antes del encabezado, nombre de hoja en runtime (una por acreditación), '
    + 'numFmt por columna (CUIT/CBU como texto, Fecha con formato de fecha), fila en blanco '
    + 'antes del TOTAL, TOTAL sin borde superior y autoFilter. Las 6 tienen este único '
    + 'consumidor; el detalle está en el comentario de `acreditacionesReporte` acá arriba.',
  gtn_gsma:
    'Es el layout del GTN que GSMA recibe desde Meta4: filas de título y de bloque antes del encabezado, '
    + 'cuatro filas de códigos (Local Language, Element Code, GL Account, Currency) después, fórmulas por fila '
    + 'y de totales armadas según la cantidad de empleados, la detracción fija debajo de los totales, el '
    + 'cuadro de autorización a la derecha con el tipo de cambio, columnas vacías o en 0 como Meta4 y celdas '
    + 'amarillas con comentario. Ninguna tiene otro consumidor; el detalle está en el comentario de `gtnGsma` '
    + 'acá arriba.',
};

/**
 * Columnas que un export `audience: 'finanzas'` puede llevar (D-020): lo
 * necesario para **pagar** o para **asentar**, y nada de HR. No es una lista de
 * deseos — es el assert de `tests/exportContracts.test.js`, así que agregar acá
 * una columna de dotación/conteo/alta-baja es una decisión explícita, no un
 * descuido.
 *
 * Los dos destinos que existen hoy piden columnas distintas y ninguno pide
 * atributos del empleado:
 *   - pagar (Acreditaciones → tesorería): legajo, nombre, CUIT, CBU, banco,
 *     importe y fecha.
 *   - asentar (asiento de FINADIET → Contaduría): cuenta, concepto y los dos
 *     lados del movimiento. Acá no aparece ni el legajo: un asiento se lee por
 *     cuenta contable, no por empleado.
 */
export const FINANZAS_ALLOWED_KEYS = new Set([
  // pagar
  'legajo', 'nombre', 'cuit', 'neto', 'fecha', 'banco', 'cbu',
  // asentar
  'cuenta', 'concepto', 'nro', 'debe', 'haber',
  // asentar, agregado con el asiento de COTY: el centro de costo es imputación
  // contable (a qué centro se carga el gasto), no un atributo del empleado, y el
  // asiento se lee agrupado por él. Los dos netos son el mismo movimiento
  // después de compensar Debe contra Haber.
  'centro_costo', 'neto_debe', 'neto_haber',
  // asentar, agregado con el Asiento Piano: el nombre de la cuenta, y la función
  // y el departamento con su nombre. Son la imputación contable de una línea
  // ya agrupada (a qué función y área se carga el gasto), no atributos de un
  // empleado: en el archivo no hay legajo ni nombre.
  'nombre_cuenta', 'id_fu', 'nombre_funcion', 'depto', 'nombre_depto',
]);

/**
 * Todas las claves de mapeo que alguna columna de ALGÚN contrato consume,
 * junto con la necesidad más fuerte que le exige cualquier export que la use
 * (CLAVE > OBLIGATORIA > OPCIONAL) y el/los contrato(s) que la consumen.
 *
 * Es la base de `blocksProgress()` (acá abajo, consumida por los gates de
 * fileUpload.js) y `pendingTabRequirements()` (controlsWizard.js) — un campo
 * no se marca a mano en dos lugares: se calcula recorriendo los contratos una
 * sola vez.
 */
export function scopedKey(fileType, key) {
  return `${fileType}::${key}`;
}

export function fieldNecessityMap() {
  const rank = { [NECESSITY.CLAVE]: 3, [NECESSITY.OBLIGATORIA]: 2, [NECESSITY.OPCIONAL]: 1 };
  const map = new Map(); // `${fileType}::${key}` -> { fileType, key, necessity, contracts }

  for (const contract of Object.values(EXPORT_CONTRACTS)) {
    for (const col of contract.columns) {
      for (const rawKey of col.from) {
        const key = scopedKey(col.fromFile, rawKey);
        // Las 2 claves que Willy pidió no tocar todavía: nunca suben de
        // OPCIONAL, sin importar qué necesidad tenga la columna que las usa.
        const necessity = NO_TOCAR_TODAVIA.has(rawKey) ? NECESSITY.OPCIONAL : col.necessity;
        const prev = map.get(key);
        if (!prev) {
          map.set(key, { fileType: col.fromFile, key: rawKey, necessity, contracts: new Set([contract.exportId]) });
        } else {
          prev.contracts.add(contract.exportId);
          if (rank[necessity] > rank[prev.necessity]) prev.necessity = necessity;
        }
      }
    }
  }
  return map;
}

/**
 * Necesidad de una clave de mapeo derivada de los contratos, o `null` si
 * ninguna columna de ningún contrato la usa (el campo no alimenta ningún
 * export declarado todavía — ver Paso 6, o es una precondición que el parser
 * hace cumplir solo, con su propio `throw`, y ningún export consume).
 */
export function necessityOfKey(fileType, key) {
  return fieldNecessityMap().get(scopedKey(fileType, key))?.necessity ?? null;
}

/**
 * Qué **tipo de dato** espera la columna que consume esta clave de mapeo, o
 * `null` si ninguna columna de ningún contrato la usa.
 *
 * Hermana de `necessityOfKey()` y por el mismo motivo: la respuesta se deriva de
 * los contratos, no se escribe a mano en la pantalla que la necesita. La usa la
 * muestra/aviso de columna (`js/ui/columnHints.js`) para decir "acá va una
 * fecha" sin que ninguna pantalla tenga su propia lista de qué es qué.
 *
 * **Ojo con qué significa `type`:** describe cómo se escribe el valor en el
 * archivo final, no qué tiene que traer la columna de origen — por eso las
 * columnas de fecha estaban declaradas `'txt'` (pasan por `fmtDate` y salen como
 * texto). Se alinearon a `'date'` las 3 que son fecha de verdad
 * (FECHA_ALTA/FECHA_BAJA/FEC_PAGO): `contractSheet.js` sólo tiene caso especial
 * para `'num'`, así que `'date'` cae en la misma rama que `'txt'` y **no cambia
 * ninguna celda de ningún `.xlsx`** (verificado con `tests/contractSheet.test.js`
 * y la comparación de workbook contra main).
 *
 * Con la misma clave en dos contratos gana el primer tipo declarado; si algún día
 * dos contratos declaran tipos distintos para la misma clave, eso es una
 * contradicción a resolver en el contrato y no algo que esta función deba
 * promediar — `tests/exportContracts.test.js` lo afirma.
 */
export function typeOfKey(fileType, key) {
  for (const contract of Object.values(EXPORT_CONTRACTS)) {
    for (const col of contract.columns) {
      if (col.fromFile === fileType && col.from.includes(key)) return col.type ?? null;
    }
  }
  return null;
}

/**
 * Sentinel para "el analista declaró que este archivo no trae esta columna"
 * — la resolución de la tensión con D-036 (Paso 2 de specs/contrato-export.md,
 * mecanismo aprobado por Willy el 2026-08-12). Mismo patrón que `NO_LIQUIDADO`
 * de `js/ui/variacionesConceptMap.js`, pero como vocabulario propio: no es lo
 * mismo "no se liquidó este período" (variable mes a mes) que "este cliente
 * no tiene esta columna" (una propiedad del cliente, estable).
 *
 * Se guarda en el mismo lugar que un nombre de columna real
 * (`state.tabExtraConfig[key] = OMITIDO` en el Paso 2; `mapping[key] = OMITIDO`
 * en la carga de archivo, y de ahí al perfil del cliente vía `saveFileProfile`)
 * a propósito: así el resto del código que hace `tm[key] ? … : null` ya trata
 * la omisión como ausencia sin ningún cambio — `row[OMITIDO]` no existe en
 * ningún archivo real, así que cae a `null` igual que si la clave nunca se
 * hubiera completado. Sólo el GATE y la UI necesitan distinguirlo
 * explícitamente.
 */
export const OMITIDO = '__omitido__';

export function esOmitido(value) {
  return value === OMITIDO;
}

/**
 * ¿Esta clave de mapeo tiene que estar resuelta para poder avanzar, SIN vía
 * de escape?
 *
 * **El contrato es un piso, nunca un techo:** puede AGREGAR obligación sobre
 * el flag legado, nunca sacarla. Es lo que el diseño siempre quiso decir (el
 * test `tests/exportContracts.test.js` lo afirma desde el Paso 0: "el mapa
 * derivado no le baja la necesidad a nada que hoy ya bloquea"), pero el código
 * decía otra cosa: un `return false` en OPCIONAL le ganaba a `legacyRequired`.
 *
 * Eso era un bug real, no teórico. `fieldNecessityMap()` es plano por clave y
 * no por `(fileType, clave)` — una fragilidad que el Paso 0 documentó como "hoy
 * no hay colisión real". Sí la había: `puestoColumn` existe en DOS archivos con
 * necesidades opuestas (`tab_control` opcional, `cat_empleados` **required**), y
 * como el contrato de `brutos_reporte` la declara OPCIONAL desde el lado del
 * Tabulado, la Columna de Puesto del Reporte de Categorías dejó de bloquear:
 * se podía subir sin ella y EE x CATEG salteaba en silencio el chequeo de
 * discrepancias de Puesto y armaba la "Distribución por Puesto" con la columna
 * sin resolver. Justo el default silencioso que el Paso 1 había cerrado para
 * esos mismos 6 campos (ver el comentario del panel de remapeo en
 * `fileUpload.js`). Con el contrato como piso, la colisión deja de poder
 * producir un gate incorrecto: cada `legacyRequired` lo aporta el `FIELD_DEFS`
 * de SU propio fileType, que sí está scopeado.
 *
 * Sobre OBLIGATORIA: bloquea igual que CLAVE, pero la diferencia es la salida.
 * Los 18 conceptos de NR son OBLIGATORIA y ningún cliente los tiene todos —
 * **bloquear sin la salida de "esto no lo trae" es peor que no bloquear**, y
 * por eso OBLIGATORIA no bloqueó acá hasta que la omisión declarada (`OMITIDO`,
 * toggle ⊘) existió en TODAS las superficies que validan con esta función: el
 * panel del Paso 2 primero (specs/contrato-export.md, Paso 2) y las dos
 * superficies de fileUpload.js después (D-041 punto 4, activado el 2026-08-13
 * — specs/obligatoria-gate-carga-archivo.md). Esta función no mira la omisión:
 * quien llama trata `OMITIDO` como resuelto (es truthy, así que pasa el
 * `!mapping[key]` de los gates igual que una columna real).
 *
 * @param {string} key
 * @param {boolean} [legacyRequired] — el `required` de FIELD_DEFS/TAB_*_FIELDS
 */
export function blocksProgress(fileType, key, legacyRequired = false) {
  const necessity = necessityOfKey(fileType, key);
  if (necessity === NECESSITY.CLAVE || necessity === NECESSITY.OBLIGATORIA) return true;
  // OPCIONAL / no contratada: el flag legado manda. Un contrato nunca
  // desactiva un `required: true` que ya existía.
  return !!legacyRequired;
}
