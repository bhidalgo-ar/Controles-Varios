// planillaPerfumistas.js — Planilla del Sindicato de Perfumistas (COTY, modo Generar Reporte)
//
// Generador, no cruce: toma el Tabulado General de Axton del mes y arma la planilla que COTY sube al
// portal del Sindicato de Perfumistas, en el .xls (Excel 97-2003) que armaba Meta4 y que el portal
// acepta: hoja `Datos` con el encabezado en negrita y fondo amarillo, y hoja `Ayuda`. Hasta ahora se
// armaba a mano copiando del Tabulado a la planilla vieja. Reglas en
// specs/planilla-sindicato-perfumistas-coty.md (aprobadas en el brief del 2026-12-01).
//
// · **Filtro antes de sumar**: sólo las filas del convenio 157/91 Perfumistas. El 600000 es también la
//   cuota de Viajantes, así que filtrar después mezclaría las dos cuotas.
// · **Consolidar por legajo sumando** (`consolidate.js`, clave del cliente): el Tabulado trae una fila
//   por liquidación, y un legajo con la mensual y la baja del mismo mes aparece dos veces.
// · **Los códigos son fijos** (`DEFAULT_PERFUMISTAS_CONFIG`), como en Saldo de vacaciones: sin editor
//   en el Paso 2. Se buscan por código, nunca por nombre.
// · **Un concepto que no vino en el Tabulado vale 0** (en el mes no se liquidó). Lo que no se completa
//   en silencio es la ficha: un legajo sin categoría, ingreso o CUIL sale con la celda vacía y avisado.

import { renderResumenDetalle, renderVerdict, renderTiles, renderIssues, renderChecks } from '../ui/resultBlocks.js';
import { renderExportMenu } from '../ui/exportMenu.js';
import { renderPlanillaPanel, NO_APLICA_REPORTE } from '../ui/planillaPanel.js';
import { downloadBlob, downloadCsv, copyRowsToClipboard } from '../utils/exportData.js';
import { formatAmount as fmtNum } from '../utils/currency.js';
import { makeLegajoKey } from '../utils/legajo.js';
import { groupRowsByLegajo, sumColumn } from './consolidate.js';
import { unreadableText } from '../parsers/importesIlegibles.js';
import { resumenStats } from './resumenStats.js';
import { armarXlsBiff8 } from '../exports/xlsBiff8.js';

/** Los códigos de concepto y los datos fijos de la planilla. */
export const DEFAULT_PERFUMISTAS_CONFIG = {
  convenio: '157/91 Perfumistas',
  basico: ['1000', '3513'],
  cuotaSindical: ['600000'],
  cuotaSolidaria: ['600015'],
  contribucion: ['880104'],
  optativoSac: ['600004'],
  vacaciones: ['2250'],
  sac: ['2804', '2805', '2808', '2809'],
  razonSocial: 'Coty Argentina S.A.',
  // Con el espacio final: es como lo mandaba Meta4 y como lo aceptó el portal.
  lugarTrabajo: 'Av.del Libertador 8620 Piso 6 ',
};

// Los conceptos de aguinaldo de Axton: si aparece uno que no está en la lista del S.A.C., la columna
// puede quedar corta.
const SAC_RE = /^28\d\d$/;

// Que la planilla sume lo mismo que el Tabulado filtrado mide si el armado perdió algo: es estructural,
// no una preferencia del analista (D-069).
const TOL = 0.01;
const EPS_FLOAT = 1e-9;

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto',
  'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

// Columnas de la planilla, con los encabezados literales de la aceptada por el portal.
const COLUMNAS = [
  { key: 'legajo',       label: 'Legajo' },
  { key: 'nombre',       label: 'Apellido y Nombre' },
  { key: 'cuil',         label: 'CUIL' },
  { key: 'razonSocial',  label: 'RAZON SOCIAL - EMPLEADOR' },
  { key: 'lugarTrabajo', label: 'Lugar de trabajo' },
  { key: 'categoria',    label: 'CATEGORIA' },
  { key: 'bruto',        label: 'SUELDO BRUTO', importe: true },
  { key: 'basico',       label: 'SUELDO BASICO', importe: true },
  { key: 'ingreso',      label: 'ANTIGÜEDAD', fecha: true },
  { key: 'cuotaSindical',  label: 'Cuota Sindical $', importe: true },
  { key: 'cuotaSolidaria', label: 'Cuota Solidaria $', importe: true },
  { key: 'contribucion',   label: 'Contribucion Empresa $', importe: true },
  { key: 'optativoSac',    label: 'Sind. Optativo Perfumistas s/SAC', importe: true },
  { key: 'vacaciones',     label: 'Vacaciones', importe: true },
  { key: 'sac',            label: 'S.A.C.', importe: true },
  { key: 'obs',            label: 'Observaciones' },
];

// Las columnas que salen de un concepto, y los descuentos entre ellas.
const GRUPOS_CONCEPTO = ['basico', 'cuotaSindical', 'cuotaSolidaria', 'contribucion', 'optativoSac', 'vacaciones', 'sac'];
const DESCUENTOS = ['cuotaSindical', 'cuotaSolidaria', 'optativoSac'];

// Los importes que se totalizan y se controlan contra el Tabulado.
const IMPORTES = COLUMNAS.filter(c => c.importe).map(c => c.key);

// La hoja Ayuda de la planilla que el portal aceptó, tal cual (texto genérico, sin datos de personas).
// Dice "En cantidad de meses" para ANTIGÜEDAD, pero la planilla lleva la fecha de ingreso: es lo que
// mandaba Meta4 (decisión 1 del brief). Se copia sin tocar.
export const HOJA_AYUDA = [
  ['Legajo', 'Numero de Legajo del Empleado dentro de su empresa'],
  ['Apellido y Nombre', 'Apellido y Nombre del Empleado'],
  ['CUIL', 'CUIL del Empleado'],
  ['RAZON SOCIAL - EMPLEADOR', 'Razon Social que declara al Empleado'],
  ['Lugar de trabajo', 'Lugar donde el Empleado desarrolla sus tareas'],
  ['CATEGORIA', 'Categoria del Empleado'],
  ['SUELDO BRUTO', 'Sueldo Bruto del Empleado'],
  ['ANTIGÜEDAD', 'En cantidad de meses'],
  ['Cuota Sindical $', 'Monto en Pesos'],
  ['Cuota Solidaria $', 'Monto en Pesos'],
  ['Contribucion Empresa $', 'Monto en Pesos'],
  ['Financiacion Proveeduría $', 'Monto en Pesos'],
  ['Vacaciones (Cuando corresponda)', 'Las vacaciones se calculan sobre el total remunerativo (sueldo bruto) dividido 25 y multiplicado la cantidad de días que le correspondan.'],
  ['S.A.C. (Cuando corresponda)', 'El Sac se calcula: a la mayor remuneración semestral (sueldo bruto) se la divide por dos y se obtiene el sac bruto al cual se le harán los respectivos descuentos.'],
  ['Observaciones', 'Anotaciones Adicionales'],
];

// Ancho de las columnas del .xls, en caracteres.
const ANCHOS = [8, 32, 13, 26, 28, 22, 14, 14, 12, 14, 14, 16, 18, 12, 12, 16];

// La ficha que la planilla necesita del Tabulado, con el nombre que se le muestra al analista.
const FICHA_OBLIGATORIA = [
  ['legajo', 'Legajo'], ['cuil', 'CUIL'], ['convenio', 'Convenio'],
  ['categoria', 'Categoría'], ['ingreso', 'Ingreso'],
];

class ErrorDeNegocio extends Error {}

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const normTexto = (s) => String(s ?? '').replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
const normConvenio = (s) => normTexto(s).toLowerCase();
const periodoAR = (p) => (p ? String(p).split('-').reverse().join('-') : '');

/** El legajo como número si es número (así lo lleva la planilla), si no el texto. */
function legajoDePlanilla(v) {
  const t = normTexto(v);
  return /^\d+$/.test(t) ? Number(t) : t;
}

/** CUIL sin guiones ni espacios, como número. `null` si no son 11 dígitos. */
function cuilDePlanilla(v) {
  const d = normTexto(v).replace(/[^\d]/g, '');
  return d.length === 11 ? Number(d) : null;
}

/**
 * Con qué signo trae el archivo los descuentos: 1 en positivo, -1 en negativo. Manda la columna Retenciones de todo el
 * Tabulado, que suma los aportes de toda la nómina y una cuota devuelta no la da vuelta. Sin esa columna, el signo de la
 * mayoría de los importes de las cuotas; empatados, positivo, que es como los trae COTY.
 */
function signoDeLosDescuentos(rows, meta, keysCuotas) {
  const retenciones = (meta.totalizadores || []).find(t => t.key === 'retenciones' && t.keyImp);
  const total = retenciones ? sumColumn(rows, retenciones.keyImp) : null;
  if (total) return Math.sign(total);
  const balance = rows.reduce((s, row) => s + keysCuotas.reduce((n, k) => n + Math.sign(row[k] ?? 0), 0), 0);
  return balance < 0 ? -1 : 1;
}

// ── run() ─────────────────────────────────────────────────────────────────────

/**
 * @param {object[]} primaryRows - `parsedRows` del Tabulado de Axton (una fila por liquidación)
 * @param {object[]} _tabRows    - sin uso (tabRequired: false)
 * @param {object}   mapping     - { tabAxtonMeta, tabAxtonFileName, period, legajoKeyMode }
 */
export function runPlanillaPerfumistas(primaryRows, _tabRows, mapping = {}) {
  try {
    return armarPlanilla(primaryRows || [], mapping || {});
  } catch (e) {
    if (e instanceof ErrorDeNegocio) return { error: e.message };
    throw e;
  }
}

function armarPlanilla(rows, mapping) {
  const meta = mapping.tabAxtonMeta || {};
  const cfg = DEFAULT_PERFUMISTAS_CONFIG;

  if (rows.length === 0) {
    throw new ErrorDeNegocio('No llegó el Tabulado General de Axton: cargalo en el Paso 2 antes de ejecutar.');
  }

  // ── Columnas obligatorias: si falta una, no se arma nada ────────────────────
  const ficha = new Set(meta.fichaPresente || []);
  const faltan = FICHA_OBLIGATORIA.filter(([k]) => !ficha.has(k)).map(([, label]) => label);
  const bruto = (meta.totalizadores || []).find(t => t.key === 'bruto' && t.keyImp);
  if (!bruto) faltan.push('Bruto');
  if (faltan.length) {
    throw new ErrorDeNegocio(
      `Al Tabulado le ${faltan.length === 1 ? 'falta la columna' : 'faltan las columnas'} `
      + `${faltan.map(f => `"${f}"`).join(', ')}, y sin ${faltan.length === 1 ? 'ella' : 'ellas'} la planilla no se puede armar. `
      + `El archivo trae: ${[...ficha].join(', ') || '(ninguna columna de ficha reconocida)'}`
      + `${(meta.totalizadores || []).length ? `; totales: ${meta.totalizadores.map(t => t.label).join(', ')}` : ''}. `
      + 'Verificá que sea el Tabulado General del mes (Resumen de Liquidación), no otro reporte de Axton.'
    );
  }

  // ── Conceptos, por código ──────────────────────────────────────────────────
  const conceptos = meta.conceptos || [];
  // Todas las columnas del código: si Axton lo repite, la segunda llega como `600000__2` y también suma.
  const columnasDe = (codigo) => conceptos.filter(c => (c.codigoBase || c.codigo) === codigo && c.keyImp);
  const keysDe = (codigos) => codigos.flatMap(columnasDe).map(c => c.keyImp);
  const grupos = {
    basico: keysDe(cfg.basico),
    cuotaSindical: keysDe(cfg.cuotaSindical),
    cuotaSolidaria: keysDe(cfg.cuotaSolidaria),
    contribucion: keysDe(cfg.contribucion),
    optativoSac: keysDe(cfg.optativoSac),
    vacaciones: keysDe(cfg.vacaciones),
    sac: keysDe(cfg.sac),
  };
  const ausentes = Object.keys(grupos).flatMap(k => cfg[k].filter(c => !columnasDe(c).length));
  const repetidos = [...new Set(GRUPOS_CONCEPTO.flatMap(k => cfg[k]))].filter(c => columnasDe(c).length > 1);

  // ── Filtro de convenio, ANTES de sumar ────────────────────────────────────
  const convenioBuscado = normConvenio(cfg.convenio);
  const perf = rows.filter(r => normConvenio(r.convenio) === convenioBuscado);
  const otras = rows.filter(r => normConvenio(r.convenio) !== convenioBuscado);
  if (perf.length === 0) {
    const vistos = [...new Set(rows.map(r => normTexto(r.convenio) || '(vacío)'))];
    throw new ErrorDeNegocio(
      `El Tabulado no trae ninguna fila del convenio "${cfg.convenio}". Convenios que trae: ${vistos.join(', ')}. `
      + 'Verificá que sea el Tabulado General de COTY del mes.'
    );
  }

  // ── Consolidar por legajo, sumando ─────────────────────────────────────────
  const keyFn = makeLegajoKey(mapping.legajoKeyMode);
  const porLegajo = groupRowsByLegajo(perf, 'legajo', { keyFn });
  const sumar = (grupo, keys) => keys.reduce((s, k) => s + (sumColumn(grupo, k) ?? 0), 0);
  // La planilla lleva los descuentos en positivo y la devolución en negativo, para que no se lea como una cuota cobrada.
  // El Tabulado de COTY ya los trae en positivo; otro export puede traerlos en negativo. Lo dice el archivo entero
  // (`signoDeLosDescuentos`), nunca cada importe: mirando de a uno, una devolución pasaría por cobrada.
  const alReves = signoDeLosDescuentos(rows, meta, DESCUENTOS.flatMap(k => grupos[k])) < 0;
  const descuento = (n) => round2(alReves ? -n : n) || 0;
  // La contribución no es un descuento y el signo con el que viene no está confirmado: manda el del total de la columna.
  const contribucionAlReves = sumar(perf, grupos.contribucion) < 0;
  const contribucionDe = (g) => (round2(sumar(g, grupos.contribucion)) * (contribucionAlReves ? -1 : 1)) || 0;
  const primerValor = (grupo, campo) => grupo.map(r => normTexto(r[campo])).find(Boolean) || null;

  const filas = [];
  for (const grupo of porLegajo.values()) {
    const ingreso = grupo.map(r => r.ingreso).find(Boolean) || null;
    const cuil = cuilDePlanilla(primerValor(grupo, 'cuil'));
    const fila = {
      legajo: legajoDePlanilla(grupo[0].legajo),
      nombre: primerValor(grupo, 'apellido_nombre'),
      cuil,
      razonSocial: cfg.razonSocial,
      lugarTrabajo: cfg.lugarTrabajo,
      categoria: primerValor(grupo, 'categoria'),
      bruto: round2(sumColumn(grupo, bruto.keyImp) ?? 0),
      basico: round2(sumar(grupo, grupos.basico)),
      ingreso,
      cuotaSindical: descuento(sumar(grupo, grupos.cuotaSindical)),
      cuotaSolidaria: descuento(sumar(grupo, grupos.cuotaSolidaria)),
      contribucion: contribucionDe(grupo),
      optativoSac: descuento(sumar(grupo, grupos.optativoSac)),
      vacaciones: round2(sumar(grupo, grupos.vacaciones)),
      sac: round2(sumar(grupo, grupos.sac)),
      obs: null,
      liquidaciones: grupo.length,
      marcas: [],
    };
    filas.push(fila);
  }
  filas.sort((a, b) => (typeof a.legajo === 'number' && typeof b.legajo === 'number')
    ? a.legajo - b.legajo : String(a.legajo).localeCompare(String(b.legajo), 'es', { numeric: true }));

  // ── Avisos (no frenan la descarga) ─────────────────────────────────────────
  const sinOptativo = [];
  const devoluciones = [];
  const faltaFicha = [];
  for (const f of filas) {
    if (f.sac > 0 && f.cuotaSindical > 0 && f.optativoSac === 0) { sinOptativo.push(f); f.marcas.push('sinOptativo'); }
    const aFavor = [...DESCUENTOS, 'contribucion'].filter(k => f[k] < 0).map(k => ({ key: k, importe: f[k] }));
    if (aFavor.length) { devoluciones.push({ legajo: f.legajo, nombre: f.nombre, conceptos: aFavor }); f.marcas.push('devolucion'); }
    const falta = [
      f.categoria ? null : 'categoría',
      f.ingreso ? null : 'fecha de ingreso',
      f.cuil !== null ? null : 'CUIL',
    ].filter(Boolean);
    if (falta.length) { faltaFicha.push({ legajo: f.legajo, nombre: f.nombre, falta }); f.marcas.push('faltaFicha'); }
  }

  const sacDesconocidos = conceptos
    .filter(c => SAC_RE.test(c.codigoBase || c.codigo) && !cfg.sac.includes(c.codigoBase || c.codigo))
    .map(c => ({ codigo: c.codigo, label: c.label || `${c.codigo} - ${c.nombre || ''}`.trim(),
      importe: round2(sumColumn(perf, c.keyImp) ?? 0) }))
    .filter(c => c.importe !== 0);

  // Del filtro: cuántas filas de otros convenios traían cuota sindical y quedaron afuera.
  const otrasConCuota = otras.filter(r => grupos.cuotaSindical.some(k => (r[k] ?? 0) !== 0));

  // ── Totales de control: planilla contra Tabulado filtrado ──────────────────
  const totales = {};
  const totalesTabulado = {};
  for (const k of IMPORTES) totales[k] = round2(filas.reduce((s, f) => s + f[k], 0));
  totalesTabulado.bruto = round2(sumColumn(perf, bruto.keyImp) ?? 0);
  totalesTabulado.basico = round2(sumar(perf, grupos.basico));
  for (const k of DESCUENTOS) totalesTabulado[k] = descuento(sumar(perf, grupos[k]));
  totalesTabulado.contribucion = contribucionDe(perf);
  totalesTabulado.vacaciones = round2(sumar(perf, grupos.vacaciones));
  totalesTabulado.sac = round2(sumar(perf, grupos.sac));

  // ── Período ───────────────────────────────────────────────────────────────
  const generales = [];
  const periodoTab = meta.periodo || null;
  const period = periodoTab || mapping.period || null;
  // El Tabulado de COTY no trae el mes (la hoja lleva la fecha de la corrida), así que
  // lo normal es usar el de la corrida sin avisar; sólo se avisa si los dos dicen distinto.
  if (periodoTab && mapping.period && mapping.period !== periodoTab) {
    generales.push(`El Tabulado es de ${periodoAR(periodoTab)} y la corrida es de ${periodoAR(mapping.period)}: la planilla sale con el período del Tabulado.`);
  }
  if (!period) generales.push('No se pudo saber el período: el archivo sale sin mes en el nombre.');
  const ilegibles = meta.importesIlegibles || [];
  if (ilegibles.length) {
    generales.push(`El Tabulado trae ${unreadableText(ilegibles)}: en la planilla no ${ilegibles.length === 1 ? 'está sumado' : 'están sumados'}. `
      + 'Corregilo en el Tabulado y volvé a cargarlo.');
  }
  if ((meta.totalesQueNoCierran || []).length) {
    generales.push(`En el Tabulado hay columnas que no cierran contra su TOTAL GENERAL: `
      + `${[...new Set(meta.totalesQueNoCierran.map(x => x.label))].join(', ')}. Puede ser una fila editada a mano.`);
  }
  if (repetidos.length) {
    generales.push(`El Tabulado trae en más de una columna ${repetidos.length === 1 ? 'el concepto' : 'los conceptos'} ${repetidos.join(', ')}: `
      + 'la planilla suma todas. Verificá que las dos correspondan.');
  }
  if (ausentes.length) {
    generales.push(`Conceptos que no vinieron en el Tabulado y van en 0: ${[...new Set(ausentes)].join(', ')}.`);
  }

  const [anio, mes] = period ? period.split('-') : [null, null];
  const fileName = period ? `Sindicato Perfumistas ${mes}-${anio}.xls` : 'Sindicato Perfumistas.xls';

  return {
    controlId: 'planilla_perfumistas',
    period,
    mesNombre: mes ? MESES[Number(mes) - 1] : '',
    anio: anio || '',
    fileName,
    tabuladoFileName: mapping.tabAxtonFileName || null,
    codigos: cfg,
    filas,
    conteos: {
      filasTabulado: rows.length,
      filasPerfumistas: perf.length,
      filasOtrosConvenios: otras.length,
      otrosConCuota: otrasConCuota.length,
      legajos: filas.length,
      conVariasLiquidaciones: filas.filter(f => f.liquidaciones > 1).length,
      brutoCero: filas.filter(f => f.bruto === 0).length,
      importesIlegibles: ilegibles.length,
    },
    totales,
    totalesTabulado,
    avisos: { sinOptativo, devoluciones, sacDesconocidos, faltaFicha, generales },
  };
}

// ── El .xls ───────────────────────────────────────────────────────────────────

/** Las hojas del .xls, en el formato de `xlsBiff8.js`. Exportada para el test. */
export function hojasPlanillaPerfumistas(results) {
  const encabezado = COLUMNAS.map(c => ({ v: c.label, t: 's', estilo: 'encabezado' }));
  const datos = results.filas.map(f => COLUMNAS.map(c => {
    const v = f[c.key];
    if (v === null || v === undefined || v === '') return null;
    if (c.fecha) return { v, t: 'd', estilo: 'fecha' };
    if (c.importe) return { v, t: 'n', estilo: 'importe' };
    return { v, t: typeof v === 'number' ? 'n' : 's' };
  }));
  return [
    { nombre: 'Datos', filas: [encabezado, ...datos], anchos: ANCHOS },
    { nombre: 'Ayuda', filas: HOJA_AYUDA.map(([a, b]) => [{ v: a, t: 's' }, { v: b, t: 's' }]), anchos: [32, 90] },
  ];
}

export function armarXlsPerfumistas(XLSX, results) {
  return armarXlsBiff8(XLSX, { hojas: hojasPlanillaPerfumistas(results) });
}

function exportarXls(results) {
  /* global XLSX */
  const bytes = armarXlsPerfumistas(XLSX, results);
  downloadBlob(new Blob([bytes], { type: 'application/vnd.ms-excel' }), results.fileName);
}

/** Los totales de control que no dan lo mismo en la planilla y en el Tabulado. */
function totalesQueNoCierran(results) {
  return IMPORTES.filter(k => Math.abs(results.totales[k] - results.totalesTabulado[k]) > TOL + EPS_FLOAT);
}

// ── summarize() ───────────────────────────────────────────────────────────────

export function summarizePlanillaPerfumistas(results) {
  if (results.error) {
    return {
      status: 'error', sinControlar: true, headline: results.error, insights: [],
      unit: null, unitsTotal: null, unitsWithDiff: null,
      diffTotalAmount: null, worstCase: null, contextNote: null,
    };
  }
  const a = results.avisos;
  const c = results.conteos;
  const insights = [];
  if (a.sinOptativo.length) insights.push({ type: 'warning', label: 'afiliados con S.A.C. sin cuota s/SAC (600004)', value: a.sinOptativo.length });
  if (a.devoluciones?.length) insights.push({ type: 'warning', label: 'legajos con una cuota devuelta (sale en negativo)', value: a.devoluciones.length });
  const noCierran = totalesQueNoCierran(results).length;
  if (noCierran) insights.push({ type: 'danger', label: 'totales de la planilla que no coinciden con el Tabulado', value: noCierran });
  const ilegibles = c.importesIlegibles || 0;   // una corrida vieja no lo trae
  if (ilegibles) insights.push({ type: 'danger', label: 'importes del Tabulado que no se pudieron leer', value: ilegibles });
  if (a.sacDesconocidos.length) insights.push({ type: 'warning', label: 'conceptos de aguinaldo fuera de la columna S.A.C.', value: a.sacDesconocidos.length });
  if (a.faltaFicha.length) insights.push({ type: 'warning', label: 'legajos sin categoría, ingreso o CUIL', value: a.faltaFicha.length });

  return {
    // Genera un archivo, no cruza nada: no hay diferencias que contar. Con un total que no cierra o un importe que no se
    // pudo leer, no va en verde.
    status: noCierran || ilegibles ? 'warning' : 'info',
    ...(noCierran || ilegibles ? { semaforoFloor: 'warn' } : {}),
    headline: `Planilla Sindicato Perfumistas ${results.mesNombre} ${results.anio} generada — ${c.legajos} legajo${c.legajos === 1 ? '' : 's'}`
      + (noCierran ? `. No la subas todavía: ${noCierran === 1 ? 'un total no coincide' : `${noCierran} totales no coinciden`} con el Tabulado.`
        : ilegibles ? `. No la subas todavía: ${ilegibles === 1 ? 'un importe del Tabulado no se pudo leer' : `${ilegibles} importes del Tabulado no se pudieron leer`}.`
          : ', lista para descargar.'),
    insights,
    unit: null,
    unitsTotal: null,
    unitsWithDiff: null,
    diffTotalAmount: null,
    worstCase: null,
    contextNote: `${c.filasPerfumistas} filas del convenio 157/91 de ${c.filasTabulado} del Tabulado`,
    resumen: resumenStats({
      unit: null,
      rows: [],
      notApplicable: ['signed', 'buckets', 'group', 'cause', 'top', 'keys'],
      bridge: {
        kind: 'counts',
        title: 'De dónde salen los legajos de la planilla',
        steps: [
          { label: 'Filas del Tabulado', amount: c.filasTabulado, tone: 'ink' },
          { label: 'Filas de otros convenios (afuera)', amount: c.filasOtrosConvenios, tone: 'ink' },
          { label: 'Legajos de la planilla', amount: c.legajos, tone: 'accent',
            note: 'convenio 157/91, sumando las liquidaciones de cada legajo' },
        ],
      },
    }),
  };
}

// ── Pantalla de resultados ────────────────────────────────────────────────────

export function renderPlanillaPerfumistasResults(results, container) {
  if (results.error) {
    container.innerHTML = `<p class="text-muted" style="padding:var(--sp-4);">${esc(results.error)}</p>`;
    return;
  }
  container.innerHTML = '';
  renderResumenDetalle(container, {
    controlId: 'planilla_perfumistas',
    resumen: (panel) => renderResumenTab(panel, results),
    planilla: (panel) => renderPlanillaTab(panel, results),
  });
}

function listaCorta(refs, max = 12) {
  const vistos = refs.slice(0, max).map(r => `${r.legajo}${r.nombre ? ` ${r.nombre}` : ''}`).join(' · ');
  return refs.length > max ? `${vistos} · y ${refs.length - max} más` : vistos;
}

const ETIQUETAS_TOTALES = {
  bruto: 'Sueldo bruto',
  basico: 'Sueldo básico (1000 + 3513)',
  cuotaSindical: 'Cuota sindical (600000)',
  cuotaSolidaria: 'Cuota solidaria (600015)',
  contribucion: 'Contribución empresa (880104)',
  optativoSac: 'Sind. optativo s/SAC (600004)',
  vacaciones: 'Vacaciones (2250)',
  sac: 'S.A.C. (2804 + 2805 + 2808 + 2809)',
};

function renderResumenTab(panel, results) {
  const c = results.conteos;
  const a = results.avisos;
  const t = results.totales;
  const noCierran = totalesQueNoCierran(results);
  const devoluciones = a.devoluciones || [];   // una corrida vieja no lo trae
  const hayAvisos = noCierran.length || devoluciones.length || a.sinOptativo.length || a.sacDesconocidos.length || a.faltaFicha.length || a.generales.length;

  renderVerdict(panel, {
    tone: hayAvisos ? 'warn' : 'ok',
    title: `Planilla Sindicato Perfumistas ${results.mesNombre} ${results.anio}: ${c.legajos} legajo${c.legajos === 1 ? '' : 's'}`,
    body: `${esc(results.tabuladoFileName || 'Tabulado de Axton')} · ${c.filasPerfumistas} filas del convenio 157/91 Perfumistas. `
      + (hayAvisos ? 'Hay avisos para revisar antes de subirla al portal (abajo); la descarga no se frena.' : 'Sin avisos.'),
  });

  renderTiles(panel, [
    { label: 'Legajos de la planilla', value: c.legajos, sub: `${c.conVariasLiquidaciones} con más de una liquidación` },
    { label: 'Filas de otros convenios', value: c.filasOtrosConvenios,
      sub: c.otrosConCuota ? `${c.otrosConCuota} con cuota 600000, quedaron afuera` : 'quedaron afuera' },
    { label: 'Sueldo bruto', value: esc(fmtNum(t.bruto)) },
    { label: 'Cuota sindical', value: esc(fmtNum(t.cuotaSindical)) },
    { label: 'Legajos con bruto 0', value: c.brutoCero, sub: 'entran igual' },
  ]);

  const items = [];
  if (noCierran.length) {
    items.push({
      sev: 'hi', who: 'Totales de control',
      what: `La planilla no suma lo mismo que el Tabulado en: ${noCierran.map(k => ETIQUETAS_TOTALES[k]).join(', ')}.`,
      why: 'No la subas al portal hasta saber por qué. Los dos importes están abajo, en los totales de control.',
    });
  }
  if (devoluciones.length) {
    items.push({
      sev: 'hi', who: 'Cuotas devueltas',
      what: `${devoluciones.length} legajo${devoluciones.length === 1 ? '' : 's'} con un importe a favor en vez de un descuento: `
        + devoluciones.slice(0, 12).map(d => `${d.legajo}${d.nombre ? ` ${d.nombre}` : ''} (${d.conceptos
          .map(x => `${ETIQUETAS_TOTALES[x.key]}: ${fmtNum(x.importe)}`).join(', ')})`).join(' · ')
        + (devoluciones.length > 12 ? ` · y ${devoluciones.length - 12} más` : '') + '.',
      why: 'En la planilla sale en negativo, para que no se lea como una cuota cobrada. Confirmá cómo lo quiere informar el sindicato antes de subirla.',
    });
  }
  if (a.sinOptativo.length) {
    items.push({
      sev: 'hi', who: 'Cuota sobre el aguinaldo',
      what: `${a.sinOptativo.length} legajo${a.sinOptativo.length === 1 ? '' : 's'} con S.A.C. y cuota sindical pero sin el 600004: ${listaCorta(a.sinOptativo)}.`,
      why: 'La columna "Sind. Optativo Perfumistas s/SAC" sale en 0. Confirmá cómo liquida Axton la cuota del afiliado sobre el aguinaldo.',
    });
  }
  if (a.sacDesconocidos.length) {
    items.push({
      sev: 'hi', who: 'Conceptos de aguinaldo',
      what: `Conceptos de aguinaldo que no están en la columna S.A.C.: ${a.sacDesconocidos.map(s => `${s.label} (${fmtNum(s.importe)})`).join(' · ')}.`,
      why: 'La columna S.A.C. suma 2804, 2805, 2808 y 2809. Si alguno de estos también es aguinaldo, la columna queda corta.',
    });
  }
  if (a.faltaFicha.length) {
    items.push({
      sev: 'lo', who: 'Datos de ficha',
      what: `${a.faltaFicha.length} legajo${a.faltaFicha.length === 1 ? '' : 's'} sin algún dato de ficha: `
        + a.faltaFicha.slice(0, 12).map(f => `${f.legajo}${f.nombre ? ` ${f.nombre}` : ''} (${f.falta.join(', ')})`).join(' · ')
        + (a.faltaFicha.length > 12 ? ` · y ${a.faltaFicha.length - 12} más` : '') + '.',
      why: 'La celda sale vacía: no se completa con otro dato. Cargala en el Tabulado o a mano antes de subir la planilla.',
    });
  }
  for (const g of a.generales) items.push({ sev: 'lo', who: 'Período y archivo', what: g });
  if (items.length) renderIssues(panel, { heading: 'Para revisar antes de subirla', items });

  renderChecks(panel, {
    heading: 'Totales de control: planilla contra el Tabulado (convenio 157/91)',
    items: IMPORTES.map(k => ({
      ok: !noCierran.includes(k),
      label: ETIQUETAS_TOTALES[k],
      detail: `${fmtNum(t[k])} en la planilla · ${fmtNum(results.totalesTabulado[k])} en el Tabulado`,
    })),
  });
}

const fechaEnPantalla = (iso) => (iso ? iso.split('-').reverse().join('/') : '—');

function renderPlanillaTab(panel, results) {
  const num = (key, label, sub, band, close) => ({ key, label, sub, band, num: true, close });
  const columns = [
    { key: 'legajo', label: 'Legajo', band: 'Empleado', cell: f => esc(f.legajo) },
    { key: 'nombre', label: 'Apellido y Nombre', band: 'Empleado', cell: f => esc(f.nombre ?? '—') },
    { key: 'cuil', label: 'CUIL', band: 'Empleado', cell: f => esc(f.cuil ?? '—') },
    { key: 'categoria', label: 'CATEGORIA', band: 'Empleado', cell: f => esc(f.categoria ?? '—') },
    { key: 'ingreso', label: 'ANTIGÜEDAD', sub: 'fecha de ingreso', band: 'Empleado', close: true, cell: f => esc(fechaEnPantalla(f.ingreso)) },
    num('bruto', 'SUELDO BRUTO', 'Bruto', 'Sueldo'),
    num('basico', 'SUELDO BASICO', '1000 + 3513', 'Sueldo', true),
    num('cuotaSindical', 'Cuota Sindical $', '600000', 'Sindicato'),
    num('cuotaSolidaria', 'Cuota Solidaria $', '600015', 'Sindicato'),
    num('contribucion', 'Contribucion Empresa $', '880104', 'Sindicato'),
    num('optativoSac', 'Sind. Optativo s/SAC', '600004', 'Sindicato', true),
    num('vacaciones', 'Vacaciones', '2250', 'Cuando corresponda'),
    num('sac', 'S.A.C.', '2804+2805+2808+2809', 'Cuando corresponda', true),
  ];

  renderPlanillaPanel(panel, {
    rows: results.filas,
    columns,
    unitLabel: 'legajos',
    // Genera un archivo y no cruza nada: los chips de caso salen en gris.
    estadoDe: () => null,
    noAplica: NO_APLICA_REPORTE,
    marcas: [
      { value: 'sinOptativo', label: 'Sin cuota s/SAC', match: f => f.marcas.includes('sinOptativo') },
      { value: 'devolucion', label: 'Cuota devuelta', match: f => f.marcas.includes('devolucion') },
      { value: 'faltaFicha', label: 'Falta ficha', match: f => f.marcas.includes('faltaFicha') },
    ],
    getLabel: f => `${f.legajo} ${f.nombre ?? ''}`,
    searchLabel: 'Buscar legajo o nombre',
    searchPlaceholder: 'Legajo o nombre…',
    stickyCols: 2,
    onExport: (exportEl) => renderExportMenu(exportEl, {
      items: [
        { key: 'xls', label: '📊 Planilla para el portal (.xls)',
          desc: `${results.fileName}, Excel 97-2003 con la hoja Ayuda, el formato que acepta el portal del sindicato.`,
          action: () => exportarXls(results) },
        { key: 'csv', label: '📄 Exportar CSV', desc: 'La tabla, sin formato.',
          action: () => downloadCsv(csvHeaders(), csvRows(results), `Sindicato_Perfumistas_${results.period || 'sin_periodo'}.csv`) },
        { key: 'copy', label: '📋 Copiar la tabla', desc: 'Se pega directo en Excel, respetando las columnas.',
          action: () => copyRowsToClipboard(csvHeaders(), csvRows(results)) },
      ],
      note: 'El archivo lleva nombre, CUIL, sueldo y cuotas de cada empleado: va al portal del sindicato y no se manda por otro lado.',
    }),
    emptyText: 'Ningún legajo quedó con los filtros puestos.',
    footnote: (shown) => `Mostrando ${shown.length} de ${results.filas.length} legajo${results.filas.length === 1 ? '' : 's'}. `
      + 'Razón social y lugar de trabajo son fijos y van en el archivo; Observaciones sale vacía.',
  });
}

const csvHeaders = () => COLUMNAS.map(c => c.label);

function csvRows(results) {
  return results.filas.map(f => COLUMNAS.map(c => {
    const v = f[c.key];
    if (v === null || v === undefined) return '';
    if (c.fecha) return fechaEnPantalla(v);
    return c.importe ? fmtNum(v) : v;
  }));
}

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
