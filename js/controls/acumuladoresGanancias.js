// acumuladoresGanancias.js — Control Acumuladores Ganancias (Axton)
//
// Control de generación (no de cruce): arma, desde los crudos `repacumuladores`
// de Axton, el archivo mensual de acumuladores de Ganancias que hoy el analista
// arma a mano con dos tablas dinámicas encadenadas y un VLOOKUP por mes. No hay
// nada contra qué comparar (status 'info', sin semáforo ni hero de diferencias).
//
// Entrada múltiple: el analista sube un crudo por cada mes que entra en el
// cálculo del SAC teórico (RG 4030: 2 meses · RG 4003: hasta 8). Cada archivo
// llega ya tageado con su período (`_period`, 'YYYY-MM') por el multi-upload de
// js/ui/fileUpload.js (initAcumuladoresMultiUpload, modelo de CONTA) — este
// módulo no sabe nada de archivos individuales, sólo de filas con `_period`.
//
// Reglas de cálculo completas en specs/control-acumuladores-ganancias.md.

import { initTabs } from '../ui/tabs.js';
import {
  renderVerdict, renderTiles, renderIssues, renderMinorObservations, renderChecks,
  renderResumenDetalle, renderRubroGrid,
} from '../ui/resultBlocks.js';
import { renderExportMenu } from '../ui/exportMenu.js';
import { createResultsToolbar, wireTableTools } from '../ui/tableTools.js';
import { renderFichasPanel } from '../ui/fichaList.js';
import { loadExcelJS, downloadWorkbook, downloadCsv, copyRowsToClipboard } from '../utils/exportData.js';
import { formatAmount as fmtNum } from '../utils/currency.js';
import { periodToLabel } from '../utils/dates.js';
import { makeLegajoKey } from '../utils/legajo.js';
import { unreadableText } from '../parsers/importesIlegibles.js';
import { resumenStats } from './resumenStats.js';
import { CHEQUEO_AUSENTES } from './aceptados.js';

// ── Códigos de acumulador (Nro) ───────────────────────────────────────────────
// Matcheo por Nro, no por texto: el origen mezcla acentuación
// ('Retencion' vs 'Retención', 'teorico' sin tilde). El texto es sólo fallback/rótulo.
export const ACUMULADORES = {
  brutoGanancias:     1100,  // Bruto para ganancias
  noRemGravado:       1101,  // No Remunerativo gravado por IIGG
  retribNoHabituales: 1107,  // Retribuciones no habituales
  sacPrimera:         1108,  // SAC primera cuota
  sacSegunda:         1109,  // SAC segunda cuota
  jubilacion:         1120,  // Retención sobre bruto - jubilación
  sindicato:          1121,  // Retencion sobre bruto - sindicato
  obraSocial:         1122,  // Retención sobre bruto - obra social
  excluyeSac:         1137,  // Excluye del SAC teorico
  retenciones:        1150,  // Retenciones efectuadas (= Impuesto a las Ganancias)
};

// ── Extras de Ganancias/topes: APAGADOS a propósito (ver D-033) ──────────────
// El objetivo de este reporte es armar el SAC teórico desde los acumuladores.
// Los chequeos de tope previsional y el gráfico de tributación de Ganancias se
// construyeron (D-031, D-032) y se replegaron: se iban del tema y arrastraban
// consideraciones que este control no puede sostener bien — la más clara, que
// el tope previsional del SAC no es el mensual (la cuota del SAC tiene su
// propio tope, del 50% del mensual), con lo cual el chequeo de topes estaba
// mal justo para lo único que este reporte calcula.
//
// El código queda entero y en su lugar. Para reactivarlo: poner esto en `true`
// — vuelven el chequeo de topes, el de "fuera de patrón", el gráfico y sus dos
// bloques del editor. Antes de hacerlo, resolver el tope propio del SAC.
const EXTRAS_GANANCIAS_HABILITADOS = false;

// Este control no cruza dos archivos: lee los acumuladores y muestra chequeos de
// coherencia sobre un solo lado. Por eso NO usa el monto de diferencia del
// cliente (D-069) — no hay una "diferencia" que el analista pueda tolerar, hay
// un dato que existe o no existe, y una suma que cierra o no cierra.
/** "Este acumulador tiene valor / a este legajo se le retuvo algo." */
const VALOR_REAL_EPS = 0.01;
/** El TOTAL que va al Excel contra lo leído del crudo: cierra al centavo. */
const RECONCILIACION_EPS = 0.01;

export const DEFAULT_ACUMULADORES_CONFIG = {
  regimen: 'RG4030',            // 'RG4003' (año calendario) | 'RG4030' (semestral)
  codigos: { ...ACUMULADORES },  // override por cliente, si otra cuenta Axton numera distinto
  // Umbrales de los chequeos de pantalla (Fase 1) — nunca se usan para tocar el
  // .xlsx exportado, sólo para "casos para revisar" en la pantalla de resultados.
  // El tope previsional es UNO SOLO y aplica sobre la BASE imponible, no sobre
  // el monto retenido: jubilación y obra social comparten la misma base máxima
  // y se diferencian por su alícuota. La retención máxima de cada uno sale de
  // `topeBaseImponible × alícuota`. El tope es un dato regulatorio (AFIP,
  // actualización RIPTE) que esta app NO puede inventar: queda en null (chequeo
  // apagado, con aviso) hasta que se cargue el valor vigente en el editor.
  topeBaseImponible:         null,  // base imponible máxima mensual (misma para 1120 y 1122)
  alicuotaJubilacion:        11,    // % sobre la base (Ley 24.241) — editable
  alicuotaObraSocial:        3,     // % sobre la base (Ley 23.660) — editable
  // Piso de Ganancias 4ta categoría: a diferencia del previsional, NO es un
  // número único para todos — depende de cargas de familia (soltero/casado/
  // hijos), que este control no tiene. Se carga sólo el caso más simple
  // (soltero, sin cargas) como referencia aproximada: el bruto mensual x 12 no
  // debería tener a nadie tributando por debajo. Se actualiza por AFIP cada
  // semestre (enero y julio) — hay que revisarlo con esa frecuencia.
  pisoGananciasMensual:      null,  // bruto mensual soltero sin cargas (AFIP, deducciones personales)
  saltoGrandeMultiplicador:  2,     // "salto grande" = el mes actual es > Nx o < 1/Nx el mes anterior
  checksEnabled: {
    reconciliacion: true,
    cuil:           true,
    sinMovimiento:  true,
    sacTeorico:     true,   // el chequeo central: ¿salió bien el SAC teórico?
    // Sólo si EXTRAS_GANANCIAS_HABILITADOS (ver arriba).
    fueraDePatron:  true,
    topes:          true,
  },
};

const ACCUM_FIELDS = [
  { key: 'brutoGanancias',     label: 'Bruto para ganancias (1100)' },
  { key: 'noRemGravado',       label: 'No Rem. gravado IIGG (1101)' },
  { key: 'retribNoHabituales', label: 'Retribuciones no habituales (1107)' },
  { key: 'sacPrimera',         label: 'SAC primera cuota (1108)' },
  { key: 'sacSegunda',         label: 'SAC segunda cuota (1109)' },
  { key: 'jubilacion',         label: 'Retención jubilación (1120)' },
  { key: 'sindicato',          label: 'Retención sindicato (1121)' },
  { key: 'obraSocial',         label: 'Retención obra social (1122)' },
  { key: 'excluyeSac',         label: 'Excluye del SAC teórico (1137)' },
  { key: 'retenciones',        label: 'Retenciones efectuadas (1150)' },
];

// Columnas de la hoja/solapa MM-AAAA (mes de proceso + SAC teórico acumulado).
//
// `key` y `label` son también los del .xlsx y el CSV — no se tocan. `band` y
// `sub` son de la planilla en pantalla (§5 de la vista estándar): la banda
// agrupa y el sub dice la BASE DE CÁLCULO abajo del título, que acá es el número
// de acumulador de Axton. Es lo que hace que la planilla se explique sola: el
// analista ve "1100" y sabe exactamente de qué columna del crudo salió.
// El ORDEN es el del archivo exportado y no cambia; las bandas se arman sobre él.
const MES_CONCEPTS = [
  { key: 'brutoGanancias', label: 'Bruto para ganancias',        band: 'Gravado del mes',     sub: '1100' },
  { key: 'retribNoHabit',  label: 'Retribuciones no habituales', band: 'Gravado del mes',     sub: '1107' },
  { key: 'noRemGravado',   label: 'No Rem. gravado IIGG',        band: 'Gravado del mes',     sub: '1101' },
  { key: 'sacSegunda',     label: 'SAC segunda cuota',           band: 'Gravado del mes',     sub: '1109' },
  { key: 'excluyeSac',     label: 'Excluye del SAC teórico',     band: 'Deducciones del mes', sub: '1137' },
  { key: 'retJubilacion',  label: 'Ret. jubilación',             band: 'Deducciones del mes', sub: '1120' },
  { key: 'retObraSocial',  label: 'Ret. obra social',            band: 'Deducciones del mes', sub: '1122' },
  { key: 'retSindicato',   label: 'Ret. sindicato',              band: 'Deducciones del mes', sub: '1121' },
  { key: 'retenciones',    label: 'Retenciones efectuadas',      band: 'Impuesto',            sub: '1150' },
  { key: 'sacTeorico',     label: 'SAC TEÓRICO',                 band: 'SAC teórico',         sub: '(gravado − deducciones) ÷ 12, sumado por mes', close: true },
];

// Columnas de la hoja/solapa DATOS (acumulado del año, del crudo más nuevo)
const DATOS_CONCEPTS = [
  { key: 'brutoGanancias', label: 'Bruto para ganancias',        band: 'Acumulado del año', sub: '1100' },
  { key: 'excluyeSac',     label: 'Excluye del SAC teórico',     band: 'Acumulado del año', sub: '1137 · no entra al TOTAL' },
  { key: 'noRemGravado',   label: 'No Rem. gravado IIGG',        band: 'Acumulado del año', sub: '1101' },
  { key: 'retribNoHabit',  label: 'Retribuciones no habituales', band: 'Acumulado del año', sub: '1107' },
  { key: 'sacPrimera',     label: 'SAC primera cuota',           band: 'Acumulado del año', sub: '1108' },
  { key: 'sacSegunda',     label: 'SAC segunda cuota',           band: 'Acumulado del año', sub: '1109' },
  { key: 'total',          label: 'TOTAL',                       band: 'Acumulado del año', sub: '1100 + 1101 + 1107 + 1108 + 1109', close: true },
  { key: 'retJubilacion',  label: 'Jubilación',                  band: 'Retenciones',       sub: '1120' },
  { key: 'retObraSocial',  label: 'Obra social',                 band: 'Retenciones',       sub: '1122' },
  { key: 'retSindicato',   label: 'Sindicato',                   band: 'Retenciones',       sub: '1121' },
  { key: 'impuesto',       label: 'IMPUESTO',                    band: 'Impuesto',          sub: '1150 · retenciones efectuadas', close: true },
];

// Columna de cada hoja → concepto de ACUMULADORES del que sale.
const MES_CODES = [
  ['brutoGanancias', 'brutoGanancias'], ['retribNoHabit', 'retribNoHabituales'], ['noRemGravado', 'noRemGravado'],
  ['sacSegunda', 'sacSegunda'], ['excluyeSac', 'excluyeSac'], ['retJubilacion', 'jubilacion'],
  ['retObraSocial', 'obraSocial'], ['retSindicato', 'sindicato'], ['retenciones', 'retenciones'],
];
const DATOS_CODES = [
  ...MES_CODES.filter(([col]) => col !== 'retenciones'), ['sacPrimera', 'sacPrimera'], ['impuesto', 'retenciones'],
];
/** Los que suman en el TOTAL de DATOS. */
const TOTAL_KEYS = ['brutoGanancias', 'noRemGravado', 'retribNoHabituales', 'sacPrimera', 'sacSegunda'];
/** Los que entran en la doceava del SAC teórico. */
const DOCEAVA_KEYS = ['brutoGanancias', 'retribNoHabituales', 'noRemGravado', 'sacSegunda', 'excluyeSac', 'jubilacion', 'obraSocial', 'sindicato'];

// Conceptos que definen si un legajo "tuvo movimiento" en el mes de proceso
// (todos los de MES_CONCEPTS salvo el SAC teórico, que es acumulado de la ventana).
const MOVEMENT_KEYS = MES_CONCEPTS.filter(c => c.key !== 'sacTeorico').map(c => c.key);

// ── run() ──────────────────────────────────────────────────────────────────────

/**
 * @param {object[]} primaryRows - filas de TODOS los crudos subidos, cada una
 *   tageada con `_period` ('YYYY-MM'), `_fileName`, `_fileIndex` (su lugar en la lista) y
 *   `_otraEmpresa` (el analista dijo que ese crudo es de otra empresa) por
 *   initAcumuladoresMultiUpload.
 * @param {object[]} _tabRows - sin uso (tabRequired: false)
 * @param {object}   mapping  - { period, acumuladoresConfig, legajoKeyMode }
 */
export function runAcumuladoresGanancias(primaryRows, _tabRows, mapping) {
  if (!primaryRows?.length) {
    return { error: 'No hay datos de Acumuladores. Subí al menos un crudo repacumuladores de Axton.' };
  }

  const cfgIn = mapping.acumuladoresConfig || {};
  const cfg = {
    ...DEFAULT_ACUMULADORES_CONFIG,
    ...cfgIn,
    codigos: { ...ACUMULADORES, ...(cfgIn.codigos || {}) },
  };
  const CODES = cfg.codigos;

  // Agrupar filas por período (un período = un crudo subido).
  const byPeriod = new Map();
  const sinPeriodo = new Set();
  for (const r of primaryRows) {
    if (!r._period) { sinPeriodo.add(r._fileName || '(archivo sin nombre)'); continue; }
    if (!byPeriod.has(r._period)) byPeriod.set(r._period, []);
    byPeriod.get(r._period).push(r);
  }
  if (sinPeriodo.size > 0) {
    return {
      error: `Falta asignar el período a ${sinPeriodo.size} archivo(s) de Acumuladores `
        + `(${[...sinPeriodo].join(', ')}). Volvé al Paso 2 y completalo antes de ejecutar.`,
    };
  }
  if (byPeriod.size === 0) {
    return { error: 'No hay datos de Acumuladores con período asignado.' };
  }

  const periods    = [...byPeriod.keys()].sort();
  const mesProceso = periods[periods.length - 1];

  // Un mes, un crudo: con dos, todo se suma dos veces y el Excel sale inflado sin que se
  // note. Sólo se aceptan dos si son de empresas distintas.
  const legajoKeyOf = makeLegajoKey(mapping.legajoKeyMode);
  const filesByPeriod = new Map([...byPeriod].map(([period, rows]) => [period, splitFiles(rows)]));
  const soloAcumulado = periods.flatMap(period => filesByPeriod.get(period)
    .filter(file => file.rows.every(r => r.operacion === 'SUMA')).map(file => `${periodToLabel(period)} (${file.name})`));
  if (soloAcumulado.length) return { error: errorDeSoloAcumulado(soloAcumulado) };
  const variasEmpresas = [...filesByPeriod.values()].some(files => files.length > 1);
  // Con más de una empresa, el mismo número de legajo en cada una son dos personas.
  const { nombres: otrasEmpresas, error: sinEmparejar } = nombrarOtrasEmpresas(filesByPeriod, legajoKeyOf);
  const empresas = variasEmpresas ? empresaPorFila([...filesByPeriod.values()].flat(), legajoKeyOf, otrasEmpresas) : null;
  const personaDe = r => (empresas ? `${empresas.get(r).toUpperCase()}|${legajoKeyOf(r.legajo)}` : legajoKeyOf(r.legajo));
  for (const period of periods) {
    const error = errorDeRepetidos(filesByPeriod.get(period), period, personaDe);
    if (error) return { error };
  }
  const entreMeses = repetidosEntreMeses(filesByPeriod);
  if (entreMeses.error || sinEmparejar) return { error: entreMeses.error || sinEmparejar };

  // Por archivo: consolidar por legajo (SUMA = acumulado a mes anterior, mes =
  // valores propios del mes, sumando todas las liquidaciones del legajo).
  const perFile = new Map();
  for (const [period, rows] of byPeriod) perFile.set(period, consolidateFile(rows, personaDe, empresas));

  const alerts = [
    ...entreMeses.alerts,
    ...(variasEmpresas ? ventanaPorEmpresa(empresas, mesProceso, cfg.regimen) : validateWindow(periods, mesProceso, cfg.regimen)),
  ];

  // ── Tabla MM-AAAA: valores del mes de proceso + SAC teórico acumulado ───────
  const mesData    = perFile.get(mesProceso);
  // `persona` sólo viaja con varias empresas: ahí el legajo solo no alcanza para saber quién es.
  const identidad = (persona, entry) => ({
    legajo: entry.legajo,
    nombre: entry.nombre,
    cuil:   entry.cuil,
    ...(variasEmpresas ? { persona, empresa: entry.empresa } : {}),
  });
  const mesRows = [...mesData.porLegajo.entries()].map(([persona, entry]) => {
    const val = key => (entry.mesSinLeer.has(CODES[key]) ? null : entry.mes[CODES[key]] ?? null);

    const row = {
      ...identidad(persona, entry),
      ...Object.fromEntries(MES_CODES.map(([col, key]) => [col, val(key)])),
    };
    // Las columnas que quedaron sin dato porque el importe del crudo no se puede leer: no son
    // un cero, y en el Excel salen vacías.
    const sinLeer = MES_CODES.filter(([, key]) => entry.mesSinLeer.has(CODES[key])).map(([col]) => col);
    if (sinLeer.length) row.sinLeer = sinLeer;
    return row;
  });

  // SAC teórico = suma de las doceavas de TODOS los meses subidos, por legajo.
  // Se guarda además el desglose por período: los chequeos del SAC teórico
  // (parcial, doceava atípica) lo necesitan, y sin él no se puede explicar de
  // dónde sale el número que el analista está por mandar.
  // Con un importe ilegible en cualquiera de los meses no hay SAC teórico: con lo que sí se
  // leyó daría un número más chico que el real.
  const sacPorPersona = new Map();  // persona -> { total, porPeriodo: Map<period, doceava>, sinLeer: period[] }
  for (const [period, data] of perFile) {
    for (const [persona, entry] of data.porLegajo) {
      const ilegible = DOCEAVA_KEYS.some(k => entry.mesSinLeer.has(CODES[k]));
      const doceava = ilegible ? null : calcDoceava(entry.mes, CODES);
      if (doceava === null && !ilegible) continue;
      if (!sacPorPersona.has(persona)) sacPorPersona.set(persona, { total: 0, porPeriodo: new Map(), sinLeer: [] });
      const sac = sacPorPersona.get(persona);
      if (ilegible) { sac.sinLeer.push(period); sac.total = null; continue; }
      if (sac.total !== null) sac.total = round2(sac.total + doceava);
      sac.porPeriodo.set(period, doceava);
    }
  }
  const sacDe = row => sacPorPersona.get(row.persona ?? legajoKeyOf(row.legajo));
  for (const row of mesRows) {
    const sac = sacDe(row);
    row.sacTeorico = sac?.total ?? null;
    if (sac?.sinLeer.length) row.sinLeer = [...(row.sinLeer || []), 'sacTeorico'];
    // El desglose por mes viaja con la fila (objeto plano, no Map): es lo que la
    // ficha muestra para explicar de dónde sale el SAC teórico de ese legajo.
    // No entra al .xlsx ni al CSV, que se arman con las columnas declaradas.
    row.sacPorPeriodo = sac ? Object.fromEntries(sac.porPeriodo) : {};
  }

  // ── Tabla DATOS: acumulado del año, SOLO del crudo más nuevo (SUMA + sus
  // propias filas de mes) — no se suman los crudos entre sí. ─────────────────
  const acumuladoDe = ([persona, entry]) => {
    const ilegible = key => entry.mesSinLeer.has(CODES[key]) || entry.sumaSinLeer.has(CODES[key]);
    const crudo = key => {
      if (ilegible(key)) return null;
      const nro = CODES[key];
      const s = entry.suma[nro];
      const m = entry.mes[nro];
      if (s === undefined && m === undefined) return null;
      return (s ?? 0) + (m ?? 0);
    };
    const val = key => { const n = crudo(key); return n === null ? null : round2(n); };

    const brutoGanancias = val('brutoGanancias');
    const noRemGravado   = val('noRemGravado');
    const retribNoHabit  = val('retribNoHabituales');
    const sacPrimera     = val('sacPrimera');
    const sacSegunda     = val('sacSegunda');

    const sinLeer = DATOS_CODES.filter(([, key]) => ilegible(key)).map(([col]) => col);
    const totalIlegible = TOTAL_KEYS.some(ilegible);
    if (totalIlegible) sinLeer.push('total');

    return {
      ...identidad(persona, entry),
      brutoGanancias,
      excluyeSac:     val('excluyeSac'),
      noRemGravado,
      retribNoHabit,
      sacPrimera,
      sacSegunda,
      // TOTAL = 1100 + 1101 + 1107 + 1108 + 1109 — sin 1137 (Excluye del SAC teórico). Se redondea una sola vez,
      // al final: redondear cada componente corre centavos y el TOTAL no da lo que suman las filas del crudo.
      total:          totalIlegible ? null : round2(sumOrNull(TOTAL_KEYS.map(crudo))),
      retJubilacion:  val('jubilacion'),
      retObraSocial:  val('obraSocial'),
      retSindicato:   val('sindicato'),
      impuesto:       val('retenciones'),
      ...(sinLeer.length ? { sinLeer } : {}),
    };
  };
  const datosRows = [...mesData.porLegajo.entries()].map(acumuladoDe);

  // Quien estaba en un crudo anterior del mismo año y no en el último (una baja, o un crudo bajado con
  // un filtro): no sale en ninguna de las dos hojas, y con él se pierden su acumulado y su SAC teórico.
  // No se agrega solo: se lo nombra con lo último que trajo, y qué hacer lo decide el analista.
  const ausentes = new Map();
  for (const period of periods.filter(p => p !== mesProceso && p.slice(0, 4) === mesProceso.slice(0, 4))) {
    for (const [persona, entry] of perFile.get(period).porLegajo) {
      if (mesData.porLegajo.has(persona)) continue;
      const row = acumuladoDe([persona, entry]);
      ausentes.set(persona, { ...row, ultimoPeriodo: period, sacTeorico: sacDe(row)?.total ?? null });
    }
  }

  // Lo leído del crudo, sumado aparte y directo de las filas: es contra lo que se compara el
  // TOTAL. Cada fila cuenta una sola vez, aunque dos conceptos tengan cargado el mismo código.
  const crudoDelMes = byPeriod.get(mesProceso);
  const leidoPorPersona = new Map();
  const codigosDelTotal = new Set(TOTAL_KEYS.map(k => CODES[k]));
  for (const r of crudoDelMes) {
    if (r.valor === null || !codigosDelTotal.has(r.nro)) continue;
    const persona = personaDe(r);
    leidoPorPersona.set(persona, (leidoPorPersona.get(persona) ?? 0) + r.valor);
  }
  for (const row of datosRows) row.leidoCrudo = round2(leidoPorPersona.get(row.persona ?? legajoKeyOf(row.legajo)) ?? 0);

  // Los importes ilegibles que pesan en lo que se genera: del último crudo, todos los
  // conceptos; de los meses anteriores, sólo los que entran en la doceava.
  const ilegibles = new Map();  // persona -> celdas
  const variosArchivos = periods.length > 1 || variasEmpresas;
  const enUso   = new Set([...MES_CODES, ...DATOS_CODES].map(([, k]) => CODES[k]));
  const doceava = new Set(DOCEAVA_KEYS.map(k => CODES[k]));
  for (const r of primaryRows) {
    if (!r.unreadable?.length) continue;
    const pesa = r._period === mesProceso ? enUso.has(r.nro) : (r.operacion !== 'SUMA' && doceava.has(r.nro));
    const persona = personaDe(r);
    if (!pesa || !mesData.porLegajo.has(persona)) continue;
    if (!ilegibles.has(persona)) ilegibles.set(persona, []);
    ilegibles.get(persona).push(...r.unreadable.map(c => (variosArchivos ? { ...c, file: r._fileName } : c)));
  }

  const checks = computeChecks({
    mesRows, datosRows, ausentes: [...ausentes.values()], sacDe, periods, mesProceso, cfg, filasLeidas: crudoDelMes.length,
    ilegiblesDe: row => ilegibles.get(row.persona ?? legajoKeyOf(row.legajo)) || [],
  });

  // Referencia aproximada para el scatter: bruto mensual (soltero sin cargas) x
  // 12. Es un caso base, no un cálculo real de Ganancias — se documenta en
  // renderScatter y nunca se usa para nada más que dibujar esta línea.
  const pisoGananciasAnualAprox = (cfg.pisoGananciasMensual === null || cfg.pisoGananciasMensual === undefined)
    ? null
    : round2(cfg.pisoGananciasMensual * 12);

  return {
    mes:       { rows: mesRows },
    datos:     { rows: datosRows },
    ausentes:  [...ausentes.values()],
    period:    mapping.period || mesProceso,
    mesProceso,
    periods,
    regimen:   cfg.regimen,
    alerts,
    checks,
    pisoGananciasAnualAprox,
  };
}

/**
 * Chequeos de pantalla (nunca tocan el .xlsx exportado). El foco es el SAC
 * teórico, que es lo que este reporte existe para calcular:
 * - SAC teórico: no se pudo calcular / quedó parcial / dio negativo / una de
 *   las doceavas se sale de la línea de las otras del mismo legajo.
 * - importes ilegibles: qué legajos quedaron con algo sin calcular, y en qué celda.
 * - lectura del crudo: el TOTAL de DATOS contra lo que suman las filas del
 *   archivo. El crudo no trae ningún total propio: esto dice que lo leído y lo
 *   generado son lo mismo, no que Axton haya calculado bien.
 * - CUIL faltante y "sin movimiento en el mes": calidad del crudo de origen.
 * Los de tope previsional y tributación de Ganancias quedan detrás de
 * EXTRAS_GANANCIAS_HABILITADOS (ver D-033).
 */
function computeChecks({ mesRows, datosRows, ausentes, sacDe, ilegiblesDe, filasLeidas, periods, mesProceso, cfg }) {
  const enabled = { ...DEFAULT_ACUMULADORES_CONFIG.checksEnabled, ...(cfg.checksEnabled || {}) };
  const issues = [];
  const quien = row => ({
    legajo: row.legajo, nombre: row.nombre,
    ...(row.persona ? { persona: row.persona, empresa: row.empresa } : {}),
  });

  // ── Importes que no se pudieron leer ───────────────────────────────────────
  // No se apaga desde la configuración: sin esto, un legajo sale incompleto en el Excel.
  let celdasIlegibles = 0, legajosIlegibles = 0;
  for (const row of datosRows) {
    const celdas = ilegiblesDe(row);
    if (celdas.length === 0) continue;
    celdasIlegibles += celdas.length;
    legajosIlegibles++;
    issues.push({
      type: 'importeIlegible', sev: 'hi', ...quien(row),
      what: `Trae ${unreadableText(celdas)}.`,
      why:  'Lo que depende de ese importe no se calculó y sale vacío en el .xlsx, no en cero. Corregilo en el crudo y volvé a subirlo.',
    });
  }

  // ── Estaba en un crudo anterior del año y no en el último ──────────────────
  // Tampoco se apaga: es gente que falta en el archivo que se está por mandar.
  for (const a of ausentes) {
    const montos = DATOS_CONCEPTS.filter(c => isVal(a[c.key] ?? null)).map(c => `${c.label} ${fmtNum(a[c.key])}`);
    issues.push({
      type: 'ausenteUltimoCrudo', sev: 'hi', ...quien(a),
      what: `Está en el crudo de ${periodToLabel(a.ultimoPeriodo)} y no en el de ${periodToLabel(mesProceso)}: no sale en el .xlsx.`,
      why:  `Acumulado del año hasta ${periodToLabel(a.ultimoPeriodo)}: ${montos.join(' · ') || 'sin importes'}`
        + `${a.sacTeorico === null ? '' : ` · SAC teórico ${fmtNum(a.sacTeorico)}`}. `
        + 'Puede ser una baja o un crudo bajado con un filtro. Si tiene que ir, bajá de nuevo el último crudo con todos o agregalo a mano.',
    });
  }

  // ── Lectura del crudo: lo que suman sus filas contra el TOTAL de DATOS ─────
  let reconciliation = { total: 0, ok: 0 };
  if (enabled.reconciliacion) {
    reconciliation = { total: datosRows.length, ok: 0, filas: filasLeidas, leido: 0, generado: 0 };
    for (const row of datosRows) {
      reconciliation.leido = round2(reconciliation.leido + row.leidoCrudo);
      reconciliation.generado = round2(reconciliation.generado + (row.total ?? 0));
      if (row.total === null) continue;   // ya está arriba, como importe ilegible
      if (round2(Math.abs(row.leidoCrudo - row.total)) <= RECONCILIACION_EPS) {
        reconciliation.ok++;
      } else {
        issues.push({
          type: 'reconciliacion', sev: 'hi', ...quien(row),
          what: 'El TOTAL de DATOS no coincide con lo que suman sus filas en el crudo.',
          why:  `En el crudo: ${fmtNum(row.leidoCrudo)} · En DATOS: ${fmtNum(row.total)}. Mirá si dos conceptos tienen cargado el mismo código de acumulador en el Paso 2.`,
        });
      }
    }
  }

  // ── CUIL faltante ───────────────────────────────────────────────────────────
  if (enabled.cuil) {
    for (const row of datosRows) {
      if (!row.cuil) {
        issues.push({
          // 'minor': calidad del dato de origen, no una diferencia a revisar —
          // va a "Observaciones menores", no al listado principal (ver D-027 / spec §2).
          type: 'cuil', sev: 'minor', ...quien(row),
          what: 'No trae CUIL en el crudo de Axton.',
          why:  'Puede ser un dato faltante en el origen — no bloquea el reporte.',
        });
      }
    }
  }

  // ── Sin movimiento en el mes de proceso (alerta SIEMPRE genérica) ──────────
  if (enabled.sinMovimiento) {
    for (const row of mesRows) {
      if (!hasMovement(row)) {
        issues.push({
          type: 'sinMovimiento', sev: 'lo', ...quien(row),
          what: 'Sin movimiento en el mes de proceso.',
          why:  'Puede deberse a una licencia, un egreso o una liquidación aún no cargada — revisar con el Tabulado, que este control no usa.',
        });
      }
    }
  }

  // ── SAC teórico: el chequeo central de este reporte ────────────────────────
  // Un solo caso por legajo, del más grave al menos: si no se pudo calcular no
  // tiene sentido además decir que quedó parcial.
  let sacStats = { total: mesRows.length, calculados: 0 };
  if (enabled.sacTeorico) {
    const mult = cfg.saltoGrandeMultiplicador || DEFAULT_ACUMULADORES_CONFIG.saltoGrandeMultiplicador;

    for (const row of mesRows) {
      const sac = sacDe(row);

      // Ya está avisado como importe ilegible: queda sin calcular.
      if (sac?.sinLeer.length) continue;

      // No liquidó en ningún mes de la ventana: no hay doceava de dónde sacarlo.
      if (!sac || sac.porPeriodo.size === 0) {
        issues.push({
          type: 'sacNoCalculado', sev: 'hi', ...quien(row),
          what: 'No se pudo calcular el SAC teórico.',
          why:  'No tiene valores propios del mes en ninguno de los crudos subidos, así que no hay doceava que acumular. Sale en cero en el .xlsx.',
        });
        continue;
      }
      sacStats.calculados++;

      // Negativo: las deducciones del mes superaron al gravado.
      if (sac.total < -0.01) {
        issues.push({
          type: 'sacNegativo', sev: 'hi', ...quien(row),
          what: `SAC teórico negativo: ${fmtNum(sac.total)}.`,
          why:  'En algún mes las deducciones (jubilación, obra social, sindicato, excluidos) superaron al gravado. Revisar ese mes antes de mandar el archivo.',
        });
        continue;
      }

      // Parcial: le faltan meses de la ventana. El mes de proceso no cuenta acá
      // — ese caso ya lo reporta "sin movimiento en el mes", no se duplica.
      const faltan = periods.filter(p => p !== mesProceso && !sac.porPeriodo.has(p));
      if (faltan.length > 0) {
        issues.push({
          type: 'sacParcial', sev: 'lo', ...quien(row),
          what: `SAC teórico armado con ${sac.porPeriodo.size} de ${periods.length} meses de la ventana.`,
          why:  `Sin doceava en: ${faltan.map(periodToLabel).join(', ')}. Puede ser un alta posterior o una licencia — el SAC teórico queda proporcional a lo que sí liquidó.`,
        });
        continue;
      }

      // Una doceava que se sale de la línea de las otras del mismo legajo.
      if (sac.porPeriodo.size >= 2) {
        const vals    = [...sac.porPeriodo.values()].sort((a, b) => a - b);
        const mediana = vals[Math.floor(vals.length / 2)];
        if (mediana > VALOR_REAL_EPS) {  // con mediana ~0 o negativa la razón no dice nada
          for (const [period, v] of sac.porPeriodo) {
            const ratio = v / mediana;
            if (ratio > mult || ratio < 1 / mult) {
              issues.push({
                type: 'doceavaAtipica', sev: 'lo', ...quien(row),
                what: `La doceava de ${periodToLabel(period)} se sale de la línea de los otros meses.`,
                why:  `${periodToLabel(period)}: ${fmtNum(v)} · mediana de sus meses: ${fmtNum(mediana)}. Puede ser un retroactivo o una liquidación extra — mirar que el SAC teórico no quede inflado.`,
              });
              break;  // un solo aviso por legajo, aunque se salgan varios meses
            }
          }
        }
      }
    }
  }

  // ── Fuera de patrón de tributación ─────────────────────────────────────────
  // No se le retuvo nada en el año, pero su total anual está por encima del
  // total más bajo al que SÍ se le retuvo. Es lo único afirmable sin la escala
  // legal — y se dice en neutral: puede haber deducciones que lo expliquen.
  if (EXTRAS_GANANCIAS_HABILITADOS && enabled.fueraDePatron) {
    const conImpuesto = datosRows.filter(r => isVal(r.total) && r.impuesto !== null && r.impuesto > VALOR_REAL_EPS);
    if (conImpuesto.length > 0) {
      const minTrib = Math.min(...conImpuesto.map(r => r.total));
      for (const row of datosRows) {
        if (!isVal(row.total) || row.total < minTrib) continue;
        if (row.impuesto !== null && row.impuesto > VALOR_REAL_EPS) continue;
        issues.push({
          type: 'fueraDePatron', sev: 'hi', legajo: row.legajo, nombre: row.nombre,
          what: 'Total anual sobre el piso de tributación, pero sin impuesto retenido.',
          why:  `Total anual: ${fmtNum(row.total)} · El más bajo con retención es ${fmtNum(minTrib)}. `
            + 'Puede tener deducciones que lo justifiquen (SIRADIG, cargas de familia) — la app no las ve.',
        });
      }
    }
  }

  // ── Coherencia de topes (sólo si están configurados) ───────────────────────
  const coherenceChecks = [];
  if (EXTRAS_GANANCIAS_HABILITADOS && enabled.topes) {
    // Un solo tope de base imponible; cada concepto deriva su techo por alícuota.
    const base = cfg.topeBaseImponible;
    const techo = alic => (base === null || base === undefined) ? null : round2(base * (alic / 100));
    const topeChecks = [
      { key: 'retJubilacion', tope: techo(cfg.alicuotaJubilacion ?? 11), alic: cfg.alicuotaJubilacion ?? 11, label: 'Retención de jubilación bajo el tope' },
      { key: 'retObraSocial', tope: techo(cfg.alicuotaObraSocial ?? 3),  alic: cfg.alicuotaObraSocial ?? 3,  label: 'Retención de obra social bajo el tope' },
    ];
    for (const tc of topeChecks) {
      if (tc.tope === null || tc.tope === undefined) {
        coherenceChecks.push({ label: tc.label, detail: 'sin base imponible máxima configurada', ok: true });
        continue;
      }
      const excedidos = mesRows.filter(r => r[tc.key] !== null && r[tc.key] > tc.tope);
      for (const row of excedidos) {
        issues.push({
          type: 'tope', sev: 'lo', legajo: row.legajo, nombre: row.nombre,
          what: `${tc.label.replace(' bajo el tope', '')} supera el techo del tope.`,
          why:  `Retenido: ${fmtNum(row[tc.key])} · Techo: ${fmtNum(tc.tope)} (${tc.alic}% de la base máxima ${fmtNum(base)}).`,
        });
      }
      coherenceChecks.push({ label: tc.label, detail: `${mesRows.length - excedidos.length}/${mesRows.length}`, ok: excedidos.length === 0 });
    }
  }
  if (enabled.reconciliacion) {
    const { ok, total, filas, leido, generado } = reconciliation;
    coherenceChecks.unshift({
      label: 'Lectura del crudo contra la hoja DATOS',
      detail: `${ok}/${total} · ${filas} filas de ${periodToLabel(mesProceso)} · `
        + (Math.abs(leido - generado) <= RECONCILIACION_EPS
          ? `TOTAL ${fmtNum(leido)} en los dos` : `TOTAL ${fmtNum(leido)} en el crudo y ${fmtNum(generado)} en DATOS`),
      ok: ok === total,
    });
  }
  if (ausentes.length > 0) {
    coherenceChecks.unshift({
      label: CHEQUEO_AUSENTES,
      detail: ausentes.length === 1 ? 'falta 1' : `faltan ${ausentes.length}`,
      ok: false,
    });
  }
  if (celdasIlegibles > 0) {
    coherenceChecks.unshift({
      label: 'Importes que no se pueden leer',
      detail: `${celdasIlegibles} en ${legajosIlegibles} legajo${legajosIlegibles === 1 ? '' : 's'}`,
      ok: false,
    });
  }
  // El del SAC teórico va primero: es lo que este reporte viene a hacer.
  if (enabled.sacTeorico) {
    coherenceChecks.unshift({
      label: 'SAC teórico calculado',
      detail: `${sacStats.calculados}/${sacStats.total}`,
      ok: sacStats.calculados === sacStats.total,
    });
  }

  return { reconciliation, sacStats, issues, coherenceChecks, legajosIlegibles };
}

// ── Un mes, un crudo ───────────────────────────────────────────────────────────

/** Los crudos de un período, cada uno con sus filas. */
function splitFiles(rows) {
  const files = new Map();
  for (const r of rows) {
    const id = `${r._fileIndex ?? ''}|${r._fileName ?? ''}`;
    if (!files.has(id)) files.set(id, { name: r._fileName || '(archivo sin nombre)', otraEmpresa: false, rows: [] });
    const file = files.get(id);
    file.rows.push(r);
    if (r._otraEmpresa === true) file.otraEmpresa = true;
  }
  return [...files.values()];
}

/** La fila sin lo que le agregó la carga: lo que decía el archivo. */
const firmaDeFila = r => JSON.stringify(Object.entries(r).filter(([k]) => !k.startsWith('_')));

/** ¿La lista es un mismo tramo repetido de punta a punta? */
const seRepiteEntero = xs => xs.some((x, n) => n > 0 && x === xs[0] && xs.length % n === 0
  && xs.every((y, i) => i < n || y === xs[i - n]));

/**
 * De qué empresa es cada fila. Axton la escribe sólo en las filas `SUMA`: las del mes toman la de
 * su legajo en ese archivo, y si el legajo no la trae, la del archivo. Si el archivo no dice
 * ninguna, queda si el analista lo marcó como de otra empresa (`otrasEmpresas`).
 *
 * @returns {Map<object, string>} fila -> empresa
 */
function empresaPorFila(files, legajoKeyOf, otrasEmpresas) {
  const out = new Map();
  for (const f of files) {
    const porLegajo = new Map();
    let delArchivo = '';
    for (const r of f.rows) {
      const empresa = String(r.empresa ?? '').trim();
      if (!empresa) continue;
      delArchivo ||= empresa;
      const k = legajoKeyOf(r.legajo);
      if (!porLegajo.has(k)) porLegajo.set(k, empresa);
    }
    const sinDato = otrasEmpresas.get(f) ?? 'Empresa sin nombre';
    for (const r of f.rows) out.set(r, porLegajo.get(legajoKeyOf(r.legajo)) || delArchivo || sinDato);
  }
  return out;
}

/** ¿El archivo no dice en ninguna fila de qué empresa es? */
const sinEmpresa = file => file.rows.every(r => String(r.empresa ?? '').trim() === '');

/**
 * Cómo se llama cada crudo marcado «de otra empresa» que no trae el nombre. Con uno por mes alcanza con «Otra empresa».
 * Con dos o más en el mismo mes cada uno es una empresa distinta, y hay que saber cuál es cuál de un mes a otro: se
 * emparejan por la gente (legajo y CUIL). Si no queda claro, no se adivina: mezclarlas daría un SAC teórico de otro.
 *
 * @returns {{ nombres: Map<object, string>, error: string|null }}
 */
function nombrarOtrasEmpresas(filesByPeriod, legajoKeyOf) {
  const nombres = new Map();
  const porMes = [...filesByPeriod].map(([period, files]) => ({ period, files: files.filter(f => f.otraEmpresa && sinEmpresa(f)) }));
  const masLargo = porMes.reduce((a, b) => (b.files.length > a.files.length ? b : a));
  if (masLargo.files.length < 2) {
    for (const { files } of porMes) for (const f of files) nombres.set(f, 'Otra empresa');
    return { nombres, error: null };
  }

  const genteDe = f => new Set(f.rows.map(r => `${legajoKeyOf(r.legajo)}|${r.cuil || r.apellido_nombre || ''}`));
  const grupos = [];   // { nombre, gente }
  const nuevoGrupo = (f) => {
    const grupo = { nombre: `Otra empresa ${grupos.length + 1} (${f.name})`, gente: genteDe(f) };
    grupos.push(grupo);
    nombres.set(f, grupo.nombre);
  };
  masLargo.files.forEach(nuevoGrupo);
  let error = null;

  for (const { period, files } of porMes) {
    if (period === masLargo.period) continue;
    const usados = new Set();
    for (const f of files) {
      const gente = genteDe(f);
      const enComun = grupos.map(g => [...gente].filter(p => g.gente.has(p)).length);
      const max = Math.max(...enComun);
      if (max === 0) { nuevoGrupo(f); usados.add(grupos.at(-1)); continue; }
      const grupo = grupos[enComun.indexOf(max)];
      if (enComun.filter(n => n === max).length > 1 || usados.has(grupo)) {
        error ??= `No se puede saber de qué empresa es «${f.name}» (${periodToLabel(period)}): hay más de un crudo de otra `
          + `empresa en ${periodToLabel(masLargo.period)}, ninguno trae la columna Empresa y la gente no alcanza para distinguirlos. `
          + 'Volvé a bajar los crudos de Axton con la columna Empresa y subilos de nuevo.';
        nuevoGrupo(f);
        continue;
      }
      usados.add(grupo);
      nombres.set(f, grupo.nombre);
      for (const p of gente) grupo.gente.add(p);
    }
  }
  return { nombres, error };
}

/**
 * El mismo crudo cargado en dos meses. Dos meses sanos pueden traer el mismo sueldo, pero no el mismo acumulado: el de
 * junio (la fila `SUMA`) ya incluye lo que se liquidó en mayo. Entonces, con el contenido idéntico dentro del mismo año
 * y algún concepto que tenga importe del mes y acumulado, es el mismo archivo y frena. Si el archivo no trae el
 * acumulado, o los meses son de años distintos, no se puede asegurar y sólo avisa.
 *
 * @returns {{ error: string|null, alerts: object[] }}
 */
function repetidosEntreMeses(filesByPeriod) {
  const vistos = new Map();   // contenido -> { file, period }
  const alerts = [];
  for (const [period, files] of [...filesByPeriod].sort(([a], [b]) => a.localeCompare(b))) {
    for (const file of files) {
      const contenido = file.rows.map(firmaDeFila).sort().join('\n');
      const antes = vistos.get(contenido);
      vistos.set(contenido, { file, period });
      if (!antes || antes.period === period) continue;
      const cuales = `«${antes.file.name}» (${periodToLabel(antes.period)}) y «${file.name}» (${periodToLabel(period)})`;
      const mov = movimientoDelMes(file.rows);
      if (mov.conAcumulado && antes.period.slice(0, 4) === period.slice(0, 4)) {
        return { error: `${cuales} traen exactamente lo mismo, también el acumulado del año, que de un mes a otro tiene que cambiar: `
          + 'es el mismo crudo cargado en dos meses. Corregí el período o subí el que falta, y volvé a ejecutar.', alerts };
      }
      if (mov.hay) {
        alerts.push({ type: 'warning', text: `${cuales} traen los mismos importes: fijate que no sea el mismo crudo cargado en dos meses.` });
      }
    }
  }
  return { error: null, alerts };
}

/** ¿Hay importes propios del mes, y alguno tiene además su acumulado (`SUMA`) para el mismo legajo y acumulador? */
function movimientoDelMes(rows) {
  const mes = new Map();
  const acumulados = new Set();
  for (const r of rows) {
    const k = `${r.legajo}|${r.nro}`;
    if (r.operacion === 'SUMA') acumulados.add(k);
    else mes.set(k, (mes.get(k) ?? 0) + (r.valor ?? 0));
  }
  const conImporte = [...mes].filter(([, v]) => Math.abs(v) > VALOR_REAL_EPS).map(([k]) => k);
  return { hay: conImporte.length > 0, conAcumulado: conImporte.some(k => acumulados.has(k)) };
}

/**
 * Por qué dos crudos no pueden convivir en el mismo mes, o `null` si pueden: uno solo sin
 * marcar, y el resto marcado como de otra empresa y con gente que no se repite.
 */
function errorDeRepetidos(files, period, personaDe) {
  const mes = periodToLabel(period);
  const nombres = fs => fs.map(f => `«${f.name}»`).join(' y ');

  const contenidos = new Map();
  for (const f of files) {
    const firmas = f.rows.map(firmaDeFila);
    // El mismo archivo con el mismo nombre puede llegar pegado, sin nada que separe uno del otro.
    if (f.rows.some(r => r.operacion === 'SUMA') && seRepiteEntero(firmas)) {
      return `«${f.name}» (${mes}) trae todas sus filas repetidas: es el mismo crudo subido más de una vez. Dejá uno solo y volvé a ejecutar.`;
    }
    const contenido = firmas.join('\n');
    if (contenidos.has(contenido)) {
      return `${nombres([contenidos.get(contenido), f])} traen exactamente lo mismo (${mes}): es el mismo crudo subido dos veces. `
        + 'Quitá uno y volvé a ejecutar.';
    }
    contenidos.set(contenido, f);
  }

  const sinMarcar = files.filter(f => !f.otraEmpresa);
  if (sinMarcar.length > 1) {
    return `Hay ${sinMarcar.length} crudos de ${mes}: ${nombres(sinMarcar)}. Va uno solo por mes: con dos, los importes se suman `
      + 'dos veces. Si alguno es de otro mes, corregile el período; si sobra, quitalo; y si son de empresas distintas, tildá en uno «Es del mismo mes, pero de otra empresa».';
  }

  const archivoDe = new Map();   // persona -> el primer crudo donde está
  for (const f of files) {
    const repetidas = new Set(f.rows.map(personaDe).filter(p => archivoDe.has(p) && archivoDe.get(p) !== f));
    if (repetidas.size > 0) {
      const otro = archivoDe.get([...repetidas][0]);
      return `${nombres([otro, f])} (${mes}) están marcados como de empresas distintas, pero ${repetidas.size} `
        + `legajo${repetidas.size === 1 ? ' está' : 's están'} en los dos con la misma empresa: los importes se sumarían dos veces. `
        + 'Revisá si son del mismo mes o si uno sobra.';
    }
    for (const r of f.rows) if (!archivoDe.has(personaDe(r))) archivoDe.set(personaDe(r), f);
  }
  return null;
}

/** Con varias empresas, la ventana se mira empresa por empresa: a una le puede faltar un mes que la otra trae. */
function ventanaPorEmpresa(empresas, mesProceso, regimen) {
  const meses = new Map();   // empresa -> { nombre, periods }
  for (const [r, nombre] of empresas) {
    const k = nombre.toUpperCase();
    if (!meses.has(k)) meses.set(k, { nombre, periods: new Set() });
    meses.get(k).periods.add(r._period);
  }
  return [...meses.values()].flatMap(({ nombre, periods }) => validateWindow([...periods].sort(), mesProceso, regimen)
    .map(a => ({ ...a, text: `${nombre}: ${a.text}` })));
}

/**
 * Consolida las filas de un crudo por persona: { suma: {nro: total}, mes: {nro: total}, legajo,
 * nombre, cuil, empresa } y, en `sumaSinLeer` / `mesSinLeer`, los acumuladores con un importe ilegible.
 */
function consolidateFile(rows, personaDe, empresas) {
  const porLegajo = new Map();
  for (const r of rows) {
    const persona = personaDe(r);
    if (!porLegajo.has(persona)) {
      porLegajo.set(persona, {
        legajo: r.legajo, empresa: empresas?.get(r) ?? '', suma: {}, mes: {}, sumaSinLeer: new Set(), mesSinLeer: new Set(), nombre: '', cuil: '',
      });
    }
    const entry = porLegajo.get(persona);
    if (!entry.nombre && r.apellido_nombre) entry.nombre = r.apellido_nombre;
    if (!entry.cuil && r.cuil) entry.cuil = r.cuil;

    if (r.unreadable?.length) (r.operacion === 'SUMA' ? entry.sumaSinLeer : entry.mesSinLeer).add(r.nro);
    if (r.valor === null) continue;  // sin valor: no aporta ni marca el concepto como presente
    const bucket = r.operacion === 'SUMA' ? entry.suma : entry.mes;
    bucket[r.nro] = (bucket[r.nro] ?? 0) + r.valor;
  }
  return { porLegajo };
}

/**
 * Doceava parte del mes sobre los valores propios (no SUMA):
 *   (Bruto + Retrib.NoHabit + NoRemGravado + SAC2da − Excluye − Jub − ObraSoc − Sindicato) / 12
 * SAC primera cuota y Retenciones no entran (ver spec). Si el legajo no tiene
 * NINGÚN valor ese mes (no liquidó), la doceava es null — se excluye del acumulado,
 * no se cuenta como cero.
 */
function calcDoceava(mesBucket, CODES) {
  const hasAny = DOCEAVA_KEYS.some(k => mesBucket[CODES[k]] !== undefined);
  if (!hasAny) return null;

  const g = k => mesBucket[CODES[k]] ?? 0;
  const total = g('brutoGanancias') + g('retribNoHabituales') + g('noRemGravado') + g('sacSegunda')
    - g('excluyeSac') - g('jubilacion') - g('obraSocial') - g('sindicato');
  return round2(total / 12);
}

/**
 * El export repacumuladores trae sólo el acumulado al mes anterior: los valores del mes salen de otro export y se pegan abajo.
 * Sin ellos no hay doceava y a DATOS le falta el mes: nada de lo que se arme sirve (D-185).
 */
function errorDeSoloAcumulado(cuales) {
  const uno = cuales.length === 1;
  return `${uno ? 'El crudo' : 'Los crudos'} de ${cuales.join(', ')} ${uno ? 'trae' : 'traen'} sólo el acumulado (Operacion = SUMA) y ningún valor del mes. `
    + 'Sin esos valores el SAC teórico da cero y a DATOS le falta el mes. '
    + `Falta el detalle de acumuladores por liquidación de ${uno ? 'ese mes' : 'esos meses'}: es otro export de Axton, con las columnas Liquidacion, Per. Liq, Acumulador, Per. Acu e Importe. `
    + 'Pegá sus filas abajo del crudo (Legajo, Nro y Valor), con Operacion vacía, y volvé a subirlo. '
    + 'Si en ese mes no se liquidó nada, pegá una sola fila, con un Legajo y un Nro de ese crudo y Valor 0.';
}

/**
 * RG 4003 = enero → mes de proceso. RG 4030 = inicio del semestre (ene o jul) →
 * mes de proceso. Valida, no recorta: sólo avisa si falta o sobra un crudo.
 */
function validateWindow(periods, mesProceso, regimen) {
  const [y, m] = mesProceso.split('-').map(Number);
  const startMonth = regimen === 'RG4003' ? 1 : (m <= 6 ? 1 : 7);

  const expected = [];
  for (let mm = startMonth; mm <= m; mm++) expected.push(`${y}-${String(mm).padStart(2, '0')}`);

  const have    = new Set(periods);
  const missing = expected.filter(p => !have.has(p));
  const extra   = periods.filter(p => !expected.includes(p));

  const regimenLabel = regimen === 'RG4003' ? 'RG 4003' : 'RG 4030';
  const alerts = [];
  if (missing.length > 0) {
    alerts.push({
      type: 'warning',
      text: `Faltan crudos de ${missing.length} mes(es) para ${regimenLabel}: ${missing.map(periodToLabel).join(', ')}.`,
    });
  }
  if (extra.length > 0) {
    alerts.push({
      type: 'warning',
      text: `Hay ${extra.length} archivo(s) fuera de la ventana esperada de ${regimenLabel}: ${extra.map(periodToLabel).join(', ')}.`,
    });
  }
  return alerts;
}

function hasMovement(row) {
  return MOVEMENT_KEYS.some(k => (row[k] !== null && Math.abs(row[k]) > VALOR_REAL_EPS) || row.sinLeer?.includes(k));
}

function isVal(v) {
  return v !== null && Math.abs(v) > VALOR_REAL_EPS;
}

function sumOrNull(values) {
  if (values.every(v => v === null)) return null;
  return values.reduce((acc, v) => acc + (v ?? 0), 0);
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

/** "2 legajos de crudos anteriores no están en el de agosto 2026": el mismo texto en la tarjeta y adentro. */
function textoAusentes({ ausentes, mesProceso }) {
  const n = ausentes.length;
  return `${n} legajo${n === 1 ? '' : 's'} de crudos anteriores del año no ${n === 1 ? 'está' : 'están'} en el de ${periodToLabel(mesProceso)}`;
}

// ── summarize() ────────────────────────────────────────────────────────────────

export function summarizeAcumuladoresGanancias(results) {
  if (results.error) {
    return {
      status: 'error', sinControlar: true, headline: results.error, insights: [],
      unit: null, unitsTotal: null, unitsWithDiff: null,
      diffTotalAmount: null, worstCase: null, contextNote: null,
      resumen: null,
    };
  }

  const totalLegajos  = results.datos.rows.length;
  const conMovimiento = results.mes.rows.filter(hasMovement).length;
  const regimenLabel  = results.regimen === 'RG4003' ? 'RG 4003' : 'RG 4030';

  const ilegibles = results.checks?.legajosIlegibles || 0;
  const ausentes = results.ausentes?.length || 0;   // una corrida vieja no lo trae
  const insights = [];
  if (ausentes) insights.push({ type: 'warning', label: 'legajos que faltan en el último crudo', value: ausentes });
  if (ilegibles) insights.push({ type: 'warning', label: 'legajos con importes que no se pueden leer', value: ilegibles });
  if (results.alerts.length) insights.push({ type: 'warning', label: 'avisos sobre los meses cargados', value: results.alerts.length });
  const paraRevisar = (results.checks?.issues || []).filter(i => !i.aceptado).length;
  if (paraRevisar) insights.push({ type: 'warning', label: 'casos para revisar', value: paraRevisar });

  return {
    // Arma un archivo, así que normalmente no lleva color. Si falta gente que ya estaba en el año, amarillo.
    status:   ausentes ? 'warning' : 'info',
    headline: (ausentes ? `${textoAusentes(results)} · ` : '') + `${totalLegajos} legajos · ${conMovimiento} con movimiento en ${periodToLabel(results.mesProceso)} · ${regimenLabel}`
      + (ilegibles ? ` · ${ilegibles} con importes que no se pueden leer` : '')
      + (results.notasAceptadas || []).map(t => ` · ${t}`).join(''),
    insights,
    unit: null, unitsTotal: null, unitsWithDiff: null,
    diffTotalAmount: null, worstCase: null, contextNote: null,
    ...(ausentes ? {
      unit: 'legajo', unitsTotal: totalLegajos + ausentes, unitsWithDiff: 0, semaforoFloor: 'warn',
      warnText: 'quedaron empleados afuera', contextNote: textoAusentes(results),
    } : {}),
    resumen: resumenDeAcumuladores(results),
  };
}

// ── El sub-objeto que dibuja el tablero del Resumen ─────────────────────────
//
// Control de generación (D-026), sin unidades de cruce: no hay legajo "de más" o
// "de menos" para medir con signo, ni una empresa contra otra, ni un rubro que
// cause la diferencia — todo eso se declara `notApplicable`. Lo único que este
// control verifica es que el TOTAL de DATOS sea lo que suman las filas del
// crudo y el SAC teórico (D-077), así que el puente cuenta eso: los
// mismos tres estados que ya definió `estadoDeFicha()` para el chip de cada
// ficha (D-082 aplicado acá) — un legajo no puede cerrar distinto en la ficha
// y en el puente del Resumen.
function resumenDeAcumuladores(results) {
  const { datos, mes, periods, mesProceso, checks } = results;
  const fichas = buildFichas({ mes, datos, issues: checks?.issues || [], periods, mesProceso });
  const total = fichas.length;

  const ausentes = results.ausentes?.length || 0;

  return resumenStats({
    unit: ausentes ? 'legajo' : null,
    rows: [],
    bridge: total > 0 ? {
      kind: 'counts',
      title: 'Cómo salió cada legajo',
      steps: [
        { label: 'Legajos evaluados',  amount: total,                                                   tone: 'ink' },
        { label: 'Completos', amount: fichas.filter(f => f.estado === 'centavo').length,       tone: 'ink' },
        { label: 'Sin comparar',       amount: fichas.filter(f => f.estado === 'sinComparar').length,   tone: 'warn' },
        { label: 'Con diferencia',     amount: fichas.filter(f => f.estado === 'conDif').length,        tone: 'error' },
        ...(ausentes ? [{ label: 'Faltan en el último crudo', amount: ausentes, tone: 'warn', note: 'no salen en el .xlsx' }] : []),
      ],
    } : null,
    notApplicable: ['signed', 'buckets', 'group', 'cause', 'top', 'keys'],
  });
}

// ── Pantalla de resultados ────────────────────────────────────────────────────
//
// Las tres solapas del estándar (Resumen · Fichas · Planilla, §2 de
// specs/vista-estandar-resultados.md) con las piezas compartidas: la barra con
// los cinco chips de estado, el buscador, Marcas ▾, Orden ▾, el KPI de la
// selección y el ⬇ Exportar ▾ último; las fichas del molde de `fichaList.js`; y
// la planilla armada con el descriptor de columnas de `renderRubroGrid()`.
//
// Este control fue el piloto del estándar: tenía fichas de primera generación
// (con los estilos escritos adentro del módulo) y una barra propia con selects
// crudos y sin exportar en la solapa de fichas. Las dos cosas se jubilaron acá.
// El veredicto queda SIEMPRE visible arriba, afuera de las solapas.
export function renderAcumuladoresResults(results, container) {
  if (results.error) {
    container.innerHTML = `<p class="text-muted" style="padding:var(--sp-4);">${esc(results.error)}</p>`;
    return;
  }

  const { mes, datos, alerts, mesProceso, periods, regimen, checks } = results;

  if (datos.rows.length === 0) {
    container.innerHTML = `<p class="text-muted" style="padding:var(--sp-4);">Acá vas a ver el resultado de este control. Esta corrida no trajo ninguna fila para comparar: revisá los archivos y volvé a ejecutarlo.</p>`;
    return;
  }

  const mesConMov   = mes.rows.filter(hasMovement);
  const sinMovCount = mes.rows.length - mesConMov.length;
  const sacTeoricoTotal = mes.rows.reduce((acc, r) => acc + (r.sacTeorico ?? 0), 0);
  const regimenLabel = regimen === 'RG4003' ? 'RG 4003' : 'RG 4030';
  const { reconciliation, sacStats, issues, coherenceChecks, legajosIlegibles = 0 } = checks;

  container.innerHTML = '';

  // ── Veredicto ──────────────────────────────────────────────────────────────
  // El titular es siempre sobre el SAC teórico: es lo que este reporte calcula.
  const reconciliaOk = reconciliation.total === 0 || reconciliation.ok === reconciliation.total;
  const sinCalcular  = (sacStats?.total ?? 0) - (sacStats?.calculados ?? 0);
  const paraRevisar  = issues.filter(i => !i.aceptado).length;
  const tone = !reconciliaOk || legajosIlegibles > 0 || sinCalcular > 0 ? 'warn' : paraRevisar > 0 ? 'warn' : 'ok';
  const title = legajosIlegibles > 0
    ? `${legajosIlegibles} legajo(s) con importes que no se pueden leer: salen incompletos en el .xlsx`
    : !reconciliaOk
    ? `El TOTAL de ${reconciliation.total - reconciliation.ok} legajo(s) no coincide con lo leído del crudo — revisar antes de usar este reporte`
    : results.ausentes?.length > 0
    ? `${textoAusentes(results)}: no ${results.ausentes.length === 1 ? 'sale' : 'salen'} en el .xlsx`
    : sinCalcular > 0
      ? `SAC teórico calculado para ${sacStats.calculados} de ${sacStats.total} legajos — ${sinCalcular} sin calcular`
      : paraRevisar > 0
        ? `SAC teórico calculado para los ${sacStats.total} legajos, con ${paraRevisar} caso(s) para revisar`
        : `SAC teórico calculado para los ${sacStats.total} legajos, sin casos para revisar`;
  renderVerdict(container, {
    tone, title,
    body: `${periodToLabel(mesProceso)} · ${regimenLabel} · ${periods.length} mes(es) en la ventana.`,
  });

  // ── Alertas de la validación de ventana ────────────────────────────────────
  if (alerts.length > 0) {
    const box = document.createElement('div');
    box.style.cssText = 'margin:var(--sp-3);padding:var(--sp-3) var(--sp-4);border-radius:var(--radius-md);background:var(--color-warning-bg);';
    box.innerHTML = alerts.map(a => `<div style="font-size:var(--text-sm);">⚠ ${esc(a.text)}</div>`).join('');
    container.appendChild(box);
  }

  // ── Solapas Resumen · Fichas · Planilla ────────────────────────────────────
  const fichas = buildFichas({ mes, datos, issues, periods, mesProceso });
  // "Con diferencia" acá es lo que no cierra: el TOTAL que no es lo leído del crudo o el
  // SAC teórico negativo (ver estadoDeFicha). Es lo que decide qué solapa abre.
  const conDiferencias = fichas.some(f => f.estado === 'conDif');

  const tabsHost = document.createElement('div');
  container.appendChild(tabsHost);

  renderResumenDetalle(tabsHost, {
    controlId: 'acumuladores_ganancias',
    conDiferencias,
    resumen: (panel) => renderResumenTab(panel, {
      datos, mesRows: mes.rows, sinMovCount, sacTeoricoTotal, periods, regimenLabel, issues, coherenceChecks,
      sinCalcular, pisoGananciasAnualAprox: results.pisoGananciasAnualAprox,
    }),
    fichas: (panel) => renderFichasTab(panel, { fichas, results }),
    planilla: (panel) => renderPlanillaTab(panel, { mesConMov, datos, sinMovCount, mesProceso, results }),
  });
}

/** Los tres ítems del ⬇ Exportar ▾ — los mismos en las dos solapas que lo llevan. */
function mountExportMenu(exportEl, results) {
  const { mes, mesProceso } = results;
  const mesConMov = mes.rows.filter(hasMovement);
  const csvHeaders = ['Legajo', 'Apellido y Nombre', ...MES_CONCEPTS.map(c => c.label)];
  const csvRows = () => mesConMov.map(r => [r.legajo, r.nombre, ...MES_CONCEPTS.map(c => fmtNum(r[c.key]))]);

  renderExportMenu(exportEl, {
    onExcel: () => exportAcumuladoresToXlsx(results),
    onCsv:   () => downloadCsv(csvHeaders, csvRows(), `Acumuladores_Ganancias_${mesProceso}.csv`),
    onCopy:  () => copyRowsToClipboard(csvHeaders, csvRows()),
  });
}

// ── Dirección A — Resumen (tiles + casos para revisar + chequeos + scatter) ──

function renderResumenTab(panel, { datos, mesRows, sinMovCount, sacTeoricoTotal, periods, regimenLabel, issues, coherenceChecks, sinCalcular, pisoGananciasAnualAprox }) {
  renderTiles(panel, [
    { label: 'Legajos', value: datos.rows.length },
    { label: 'SAC teórico total', value: fmtNum(sacTeoricoTotal) },
    { label: 'Sin SAC teórico', value: sinCalcular ?? 0, tone: (sinCalcular ?? 0) > 0 ? 'warn' : undefined,
      sub: issues.some(i => i.type === 'importeIlegible') ? 'no liquidaron, o tienen un importe que no se puede leer' : 'no liquidaron en ningún mes' },
    { label: 'Sin movimiento en el mes', value: sinMovCount, tone: sinMovCount > 0 ? 'warn' : undefined },
    { label: 'Meses en ventana', value: periods.length, sub: regimenLabel },
  ]);

  const mainIssues  = issues.filter(i => i.sev !== 'minor');
  const minorIssues = issues.filter(i => i.sev === 'minor');
  const mainLegajos = new Set(mainIssues.map(i => i.legajo)).size;

  if (mainIssues.length > 0) {
    renderIssues(panel, {
      heading: `Casos para revisar · ${mainLegajos} legajo${mainLegajos === 1 ? '' : 's'}`,
      items: mainIssues.map(i => ({
        sev: i.sev, who: quienEs(i), what: i.what, why: i.why,
      })),
    });
  } else {
    const p = document.createElement('p');
    p.className = 'text-muted';
    p.style.cssText = 'font-size:var(--text-sm);margin:var(--sp-3);';
    p.textContent = 'Sin casos para revisar.';
    panel.appendChild(p);
  }

  if (minorIssues.length > 0) {
    renderMinorObservations(panel, minorIssues.map(i => ({
      who: quienEs(i), sub: i.sub, what: i.what, why: i.why,
    })));
  }

  renderChecks(panel, { heading: 'Chequeos de coherencia', items: coherenceChecks });

  if (EXTRAS_GANANCIAS_HABILITADOS) renderScatter(panel, datos.rows, pisoGananciasAnualAprox);
}


/**
 * Dispersión total anual gravado (DATOS.total) vs. impuesto retenido
 * (DATOS.impuesto = acumulador 1150). Ojo: la app **no calcula** el impuesto —
 * lo lee tal cual del crudo de Axton. Acá sólo lo grafica.
 *
 * El "piso real de tributación" es el total anual MÁS BAJO entre los legajos a
 * los que Axton efectivamente les retuvo algo. Es un valor observado en estos
 * datos, NO el mínimo no imponible legal (que la app no conoce). Sirve para lo
 * único que puede afirmarse sin la escala: a la derecha de esa línea y sobre el
 * eje (impuesto 0) no debería haber casi nadie — quien caiga ahí queda como
 * "fuera de patrón", en texto neutral, nunca como error (spec §3, caso 1561).
 *
 * `pisoGananciasAnualAprox`, si está cargado, agrega una SEGUNDA línea: el piso
 * legal aproximado de Ganancias (bruto mensual soltero sin cargas × 12, dato de
 * AFIP). Es el caso más simple posible — no vale para nadie con cónyuge o
 * hijos — y sólo sirve para comparar de un vistazo contra el piso observado:
 * si están muy lejos uno del otro, algo amerita revisión (código de acumulador
 * mal mapeado, deducciones atípicas, etc.), nunca una certeza por sí sola.
 */
function renderScatter(panel, datosRows, pisoGananciasAnualAprox = null) {
  // `impuesto === null` = el crudo no trae fila 1150 para ese legajo, o sea que
  // no se le retuvo nada. Para el gráfico eso es un 0 real (mismo criterio que
  // el chequeo `fueraDePatron`), no un "sin dato" que haya que excluir.
  const points = datosRows
    .filter(r => isVal(r.total) && r.total > 0)
    .map(r => ({ legajo: r.legajo, nombre: r.nombre, x: r.total, y: Math.max(0, r.impuesto ?? 0) }));

  if (points.length < 3) return; // muy pocos puntos para que un gráfico aporte algo

  const tributan = points.filter(p => p.y > VALOR_REAL_EPS);
  if (tributan.length === 0) return;
  const minTrib = Math.min(...tributan.map(p => p.x)); // piso real observado

  // 't' tributa · 'f' fuera de patrón (no tributa pero está sobre el piso) · 'n' no tributa
  const clase = p => p.y > VALOR_REAL_EPS ? 't' : (p.x >= minTrib ? 'f' : 'n');
  const grupos = { t: 0, n: 0, f: 0 };
  for (const p of points) grupos[clase(p)]++;

  const maxX = Math.max(...points.map(p => p.x), pisoGananciasAnualAprox ?? 0);
  const maxY = Math.max(...points.map(p => p.y));
  // MT deja aire arriba para que el rótulo del eje Y no se pise con el tick más alto.
  const W = 720, H = 310, ML = 62, MR = 14, MT = 28, MB = 40;
  const pw = W - ML - MR, ph = H - MT - MB;
  const sx = v => ML + (v / maxX) * pw;
  const sy = v => MT + ph - (v / maxY) * ph;

  const ticks = (max, n = 4) => Array.from({ length: n + 1 }, (_, i) => (max / n) * i);
  const fmtM = v => v === 0 ? '0' : `${(v / 1e6).toLocaleString('es-AR', { maximumFractionDigits: 1 })} M`;

  const COLORS = { t: 'var(--color-primary)', n: 'var(--color-text-muted)', f: 'var(--color-warning)' };

  const wrap = document.createElement('div');
  wrap.style.cssText = 'margin:var(--sp-3);padding:var(--sp-3) var(--sp-4);border-radius:var(--radius-md);background:var(--color-bg-subtle);overflow-x:auto;';
  wrap.innerHTML = `
    <div class="rb-section-h">¿Quién tributa? — total anual gravado vs. impuesto retenido</div>
    <p class="text-muted" style="font-size:var(--text-sm);margin:0 0 var(--sp-2);">
      Cada punto es un legajo. <strong>${grupos.t} de ${points.length}</strong>
      (${Math.round(grupos.t / points.length * 100)}%) tienen impuesto retenido. La línea marca el total anual
      más bajo que sí tributa: <strong>${fmtNum(minTrib)}</strong>. A su derecha, sobre el eje, no debería
      haber casi nadie${grupos.f > 0 ? ` — y hay ${grupos.f}` : ''}.
    </p>
    <svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:${W}px;height:auto;overflow:visible;" role="img"
      aria-label="Dispersión de total anual gravado contra impuesto retenido por legajo">
      ${ticks(maxY).map(v => `
        <line x1="${ML}" y1="${sy(v).toFixed(1)}" x2="${W - MR}" y2="${sy(v).toFixed(1)}" stroke="var(--color-border)" stroke-width="1"/>
        <text x="${ML - 9}" y="${(sy(v) + 4).toFixed(1)}" text-anchor="end" font-size="12" fill="var(--color-text-muted)">${fmtM(v)}</text>
      `).join('')}
      ${ticks(maxX).map(v => `
        <text x="${sx(v).toFixed(1)}" y="${H - MB + 18}" text-anchor="middle" font-size="12" fill="var(--color-text-muted)">${fmtM(v)}</text>
      `).join('')}
      <line x1="${sx(minTrib).toFixed(1)}" y1="${MT}" x2="${sx(minTrib).toFixed(1)}" y2="${MT + ph}"
        stroke="var(--color-warning)" stroke-width="2"/>
      <text x="${(sx(minTrib) + 7).toFixed(1)}" y="${MT + 12}" font-size="12" fill="var(--color-warning)" font-weight="700">
        Piso real de tributación · ${fmtM(minTrib)}
      </text>
      ${pisoGananciasAnualAprox !== null ? `
        <line x1="${sx(pisoGananciasAnualAprox).toFixed(1)}" y1="${MT}" x2="${sx(pisoGananciasAnualAprox).toFixed(1)}" y2="${MT + ph}"
          stroke="var(--color-text-muted)" stroke-width="2" stroke-dasharray="5 4"/>
        <text x="${(sx(pisoGananciasAnualAprox) + 7).toFixed(1)}" y="${MT + ph - 6}" font-size="12" fill="var(--color-text-muted)" font-weight="700">
          Piso AFIP aprox. (soltero sin cargas) · ${fmtM(pisoGananciasAnualAprox)}
        </text>
      ` : ''}
      ${points.map(p => {
        const c = clase(p);
        return `<circle cx="${sx(p.x).toFixed(1)}" cy="${sy(p.y).toFixed(1)}" r="${c === 'f' ? 6 : 4}"
          fill="${COLORS[c]}"${c === 'n' ? ' opacity="0.45"' : ''}${c === 'f' ? ' stroke="var(--color-surface)" stroke-width="2"' : ''}>
          <title>Legajo ${esc(p.legajo)} — ${esc(p.nombre)}: total anual ${fmtNum(p.x)} · impuesto ${fmtNum(p.y)}</title>
        </circle>`;
      }).join('')}
      <text x="${ML}" y="${H - 4}" font-size="12" fill="var(--color-text-muted)">Total anual gravado (bruto + no rem. + retribuciones + SAC)</text>
      <text x="6" y="12" font-size="12" fill="var(--color-text-muted)">Impuesto</text>
    </svg>
    <div style="display:flex;gap:var(--sp-4);flex-wrap:wrap;font-size:var(--text-sm);margin-top:var(--sp-2);">
      <span><span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${COLORS.t};"></span> Tributa (${grupos.t})</span>
      <span><span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${COLORS.n};opacity:.45;"></span> No tributa (${grupos.n})</span>
      <span><span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${COLORS.f};"></span> Fuera de patrón (${grupos.f})</span>
    </div>
    <p class="text-muted" style="font-size:var(--text-sm);margin-top:var(--sp-2);">
      El piso naranja sale de estos datos (el total más bajo con retención), no de la escala del art. 94 ni del
      mínimo no imponible legal. Un "fuera de patrón" puede tener deducciones que lo expliquen (SIRADIG, cargas
      de familia); es un caso para mirar, no un error confirmado.
      ${pisoGananciasAnualAprox !== null ? `
        La línea gris es la referencia de AFIP para el caso más simple (soltero, sin cargas) — no aplica a
        quien tenga cónyuge o hijos, y se actualiza cada semestre (enero y julio).
        ${Math.abs(minTrib - pisoGananciasAnualAprox) / pisoGananciasAnualAprox > 0.3
          ? ' Están bastante alejadas entre sí — vale la pena revisar el mapeo de acumuladores o la configuración del régimen.'
          : ' Están razonablemente cerca.'}
      ` : ' Cargá el piso de Ganancias en el editor de umbrales para compararlo contra este valor observado.'}
    </p>
  `;
  panel.appendChild(wrap);
}

/** Con varias empresas el número de legajo se repite: se dice de cuál es. */
const quienEs = x => `Legajo ${x.legajo} — ${x.nombre}${x.empresa ? ` (${x.empresa})` : ''}`;

// ── Dirección B — Fichas por legajo ──────────────────────────────────────────
//
// **En qué estado cerró cada legajo, para este control.** Los cinco chips son
// los mismos en los 21 controles, pero qué significa cada uno lo define el
// control: acá no hay dos archivos que se crucen, así que "cómo cerró" es la
// pregunta que este reporte sí se hace — ¿el TOTAL que va a DATOS es lo que
// suman las filas del crudo, y salió el SAC teórico?
//
//   Con diferencia   → el TOTAL no es lo leído, o el SAC teórico dio negativo
//   Dentro del margen→ NO APLICA: este control no usa el monto de diferencia del
//                      cliente (D-069). El TOTAL es lo leído o no lo es; no hay
//                      una zona gris que tolerar.
//   Al centavo       → el TOTAL es lo leído y el SAC teórico salió completo
//   Sin comparar     → hay un importe que no se puede leer, no hay doceava en
//                      ningún mes de la ventana, o el SAC teórico quedó armado
//                      con menos meses de los que la ventana pide
//
// Lo demás que le puede pasar a un legajo —sin movimiento en el mes, una doceava
// que se sale de la línea, que no traiga CUIL— no es un grado de cierre: es el
// segundo eje, y va en Marcas ▾ (§3).
const ESTADO_POR_ISSUE = {
  ausenteUltimoCrudo: 'sinComparar',
  reconciliacion:  'conDif',
  sacNegativo:     'conDif',
  importeIlegible: 'sinComparar',
  sacNoCalculado:  'sinComparar',
  sacParcial:      'sinComparar',
  // Estos no dicen cómo cerró — son marcas (ver MARCAS_ACUM).
  sinMovimiento:   null,
  doceavaAtipica:  null,
  cuil:            null,
  // Los dos de EXTRAS_GANANCIAS_HABILITADOS (D-033), por si se reactivan.
  fueraDePatron:   null,
  tope:            null,
};

const NO_APLICA_ACUM = {
  margen: 'no cruza dos archivos, así que no usa la tolerancia del '
    + 'cliente — el TOTAL es lo que suma el crudo o no lo es',
};

/** Peor primero: si un legajo tiene varios, gana el que más importa. */
const ORDEN_ESTADO = ['conDif', 'sinComparar', 'centavo'];

function estadoDeFicha(ficha) {
  let peor = 'centavo';
  for (const i of ficha.issues) {
    // Un tipo de issue que nadie mapeó no puede quedar escondido en verde: se
    // lee como que no cierra hasta que alguien lo clasifique acá arriba.
    const estado = (i.type in ESTADO_POR_ISSUE) ? ESTADO_POR_ISSUE[i.type] : 'conDif';
    if (!estado) continue;
    if (ORDEN_ESTADO.indexOf(estado) < ORDEN_ESTADO.indexOf(peor)) peor = estado;
  }
  return peor;
}

const SEVERIDAD_POR_ESTADO = { conDif: 'error', sinComparar: 'warn', centavo: 'ok' };

/**
 * El segundo eje: qué MÁS le pasa al legajo. Acá van los avisos que NO son un
 * grado de cierre — los que sí lo son (SAC parcial, SAC negativo) ya están en el
 * chip de estado y en el badge de la ficha, y repetirlos como marca haría que la
 * misma cosa se diga dos veces en la misma tarjeta.
 */
const MARCAS_ACUM = [
  { value: 'sinMov',  label: 'Sin movimiento en el mes', match: f => !f.tieneMovimiento },
  { value: 'doceava', label: 'Doceava atípica',          match: f => f.issues.some(i => i.type === 'doceavaAtipica') },
  { value: 'sinCuil', label: 'No trae CUIL',             match: f => f.issues.some(i => i.type === 'cuil') },
];

/** Los descriptores de ficha del control (§4). Uno por legajo de DATOS. */
function buildFichas({ mes, datos, issues, periods, mesProceso }) {
  const idDe = x => x.persona ?? x.legajo;   // `persona` sólo con varias empresas
  const issuesByLegajo = new Map();
  for (const i of issues) {
    if (!issuesByLegajo.has(idDe(i))) issuesByLegajo.set(idDe(i), []);
    issuesByLegajo.get(idDe(i)).push(i);
  }
  const mesByLegajo = new Map(mes.rows.map(r => [idDe(r), r]));

  return datos.rows.map(d => {
    const legajoIssues = issuesByLegajo.get(idDe(d)) || [];
    const mesRow = mesByLegajo.get(idDe(d)) || null;
    const base = {
      id: idDe(d),
      name: d.nombre,
      datos: d,
      mes: mesRow,
      tieneMovimiento: mesRow ? hasMovement(mesRow) : false,
      issues: legajoIssues,
    };
    base.estado = estadoDeFicha(base);
    return { ...base, ...presentacionDeFicha(base, { periods, mesProceso }) };
  });
}

/** Lo que se ve de la ficha: cerrada arriba, y el cuerpo que se dibuja al abrir. */
function presentacionDeFicha(f, { periods, mesProceso }) {
  const d = f.datos;
  const sev = SEVERIDAD_POR_ESTADO[f.estado] || 'info';
  // El badge dice POR QUÉ el legajo quedó en ese estado, así que sale del issue
  // que definió el estado — no de cualquiera. Lo que no mueve el estado es una
  // marca y va en su propia línea.
  const deEstado = f.issues.filter(i => ESTADO_POR_ISSUE[i.type]);
  const principal = deEstado.find(i => i.sev === 'hi') || deEstado[0];

  // La misma cuenta que hace computeChecks: lo que suman las filas del crudo
  // contra el TOTAL de DATOS. Una corrida guardada antes no trae lo leído del
  // crudo: ahí se muestra la suma de los componentes, que es lo que tenía.
  const calculado = d.leidoCrudo ?? round2(sumOrNull([d.brutoGanancias, d.noRemGravado, d.retribNoHabit, d.sacPrimera, d.sacSegunda]));
  const calculadoLabel = d.leidoCrudo === undefined ? 'Suma de los componentes'
    : d.sinLeer?.includes('total') ? 'Suma de lo que se pudo leer' : 'Suma de las filas del crudo';
  const residuo = (calculado === null || d.total === null) ? null : round2(calculado - d.total);
  const hayResiduo = residuo !== null && Math.abs(residuo) > RECONCILIACION_EPS;

  const doceavas = Object.entries(f.mes?.sacPorPeriodo || {}).sort(([a], [b]) => a.localeCompare(b));
  const sacTeorico = f.mes?.sacTeorico ?? null;

  // La cascada que produce el número grande de la ficha, con la MISMA cuenta que
  // hace calcDoceava: gravado − deducciones, dividido 12, sumado mes a mes. Acá
  // no se recalcula nada: se muestra de dónde sale.
  const m = f.mes;
  const gravadoMes     = m ? sumOrNull([m.brutoGanancias, m.retribNoHabit, m.noRemGravado, m.sacSegunda]) : null;
  const deduccionesMes = m ? sumOrNull([m.excluyeSac, m.retJubilacion, m.retObraSocial, m.retSindicato]) : null;
  const baseMes = (gravadoMes === null && deduccionesMes === null)
    ? null : round2((gravadoMes ?? 0) - (deduccionesMes ?? 0));
  const doceavaMes = f.mes?.sacPorPeriodo?.[mesProceso] ?? null;
  const sacNegativo = sacTeorico !== null && sacTeorico < -VALOR_REAL_EPS;

  const marks = MARCAS_ACUM
    .filter(m => m.match(f))
    .map(m => ({ text: m.label, tone: m.value === 'sinCuil' ? 'neutral' : 'info' }));

  return {
    unit: d.legajo,
    severity: sev,
    tag: { text: periodToLabel(mesProceso) },
    badge: principal
      ? { text: tituloCorto(principal.what), title: principal.what, tone: principal.sev === 'hi' ? 'error' : 'warn' }
      : undefined,
    context: [
      ...(d.empresa ? [d.empresa] : []),
      f.tieneMovimiento ? 'Con movimiento en el mes' : 'Sin movimiento en el mes',
      `${doceavas.length} de ${periods.length} mes${periods.length === 1 ? '' : 'es'} con doceava`,
    ],
    marks,
    amountLabel: 'SAC teórico',
    amount: sacTeorico,
    amountTone: sev === 'error' ? 'error' : sev === 'warn' ? 'warn' : undefined,
    body: {
      // 1. La tira: la cascada del SAC teórico, que es lo que este reporte
      //    calcula y el número grande de la ficha. Del gravado del mes a lo que
      //    termina en el archivo. En rojo si dio negativo — ahí hay algo mal.
      strip: [
        { label: 'Gravado del mes', value: gravadoMes },
        { label: '− Deducciones', value: deduccionesMes },
        { label: 'Base del mes', value: baseMes, invert: true },
        { label: '÷ 12 = doceava del mes', value: doceavaMes },
        { label: 'SAC teórico', value: sacTeorico, residuo: sacNegativo },
      ],
      // 2. Las dos tablas: a la izquierda los componentes y lo que suma el crudo, a la derecha lo que se generó.
      tables: [
        {
          title: 'Lo que trae el crudo — los componentes del TOTAL',
          rows: [
            { label: 'Bruto para ganancias',        code: '1100', value: d.brutoGanancias },
            { label: 'No Rem. gravado IIGG',        code: '1101', value: d.noRemGravado },
            { label: 'Retribuciones no habituales', code: '1107', value: d.retribNoHabit },
            { label: 'SAC primera cuota',           code: '1108', value: d.sacPrimera },
            { label: 'SAC segunda cuota',           code: '1109', value: d.sacSegunda },
          ],
          foot: { label: calculadoLabel, value: calculado, tone: 'ink' },
        },
        {
          title: 'Lo que va al .xlsx — hoja DATOS',
          rows: [
            { label: 'TOTAL acumulado del año', code: '1100…1109', value: d.total },
            { label: 'Excluye del SAC teórico', code: '1137', value: d.excluyeSac },
            { label: 'Jubilación',              code: '1120', value: d.retJubilacion },
            { label: 'Obra social',             code: '1122', value: d.retObraSocial },
            { label: 'Sindicato',               code: '1121', value: d.retSindicato },
            { label: 'Impuesto retenido',       code: '1150', value: d.impuesto },
          ],
          foot: { label: 'Diferencia', value: residuo, tone: hayResiduo ? 'error' : 'ink' },
        },
      ],
      // 3. El detalle: de dónde sale el SAC teórico, mes por mes.
      detail: doceavas.length > 0 ? {
        title: 'De dónde sale el SAC teórico — una doceava por mes',
        columns: [
          { key: 'mes', label: 'Mes de la ventana' },
          { key: 'doceava', label: 'Doceava', num: true },
        ],
        rows: doceavas.map(([period, doceava]) => ({
          mes: periodToLabel(period),
          doceava,
          tone: doceava >= 0 ? 'pos' : 'neg',
        })),
        foot: { label: 'SAC teórico acumulado', value: sacTeorico },
      } : undefined,
      // 4. La conclusión: qué mirar, no un resumen.
      conclusion: conclusionDeFicha(f, { residuo, hayResiduo, periods, doceavas, sacTeorico }),
    },
  };
}

/** No un resumen: una instrucción. Descarta lo que ya quedó explicado. */
function conclusionDeFicha(f, { residuo, hayResiduo, periods, doceavas, sacTeorico }) {
  if (hayResiduo) {
    return {
      tone: 'error',
      title: `El TOTAL de DATOS difiere del crudo en ${fmtNum(residuo)}`,
      text: 'Las filas de este legajo en el crudo más nuevo no suman el TOTAL que va al .xlsx. Mirá en «Códigos de '
        + 'acumulador» del Paso 2 si dos conceptos tienen cargado el mismo número: el SAC teórico se calcula con los mismos valores.',
    };
  }
  const ilegible = f.issues.find(i => i.type === 'importeIlegible');
  if (ilegible) return { tone: 'warn', title: 'Hay un importe que no se puede leer', text: `${ilegible.what} ${ilegible.why}` };
  if (f.issues.some(i => i.type === 'sacNegativo')) {
    return {
      tone: 'error',
      title: `El SAC teórico dio negativo: ${fmtNum(sacTeorico)}`,
      text: 'En alguno de los meses las deducciones (excluidos, jubilación, obra social, sindicato) superaron al '
        + 'gravado. La tabla de arriba dice en cuál: revisá ese mes antes de mandar el archivo.',
    };
  }
  if (f.issues.some(i => i.type === 'sacNoCalculado')) {
    return {
      tone: 'warn',
      title: 'No hay con qué calcular el SAC teórico',
      text: 'Este legajo no tiene valores propios del mes en ninguno de los crudos subidos, así que no hay doceava '
        + 'que acumular y sale en cero en el .xlsx. Confirmá si tenía que liquidar en alguno de esos meses.',
    };
  }
  if (f.issues.some(i => i.type === 'sacParcial')) {
    return {
      tone: 'warn',
      title: `SAC teórico armado con ${doceavas.length} de ${periods.length} meses`,
      text: 'Queda proporcional a lo que sí liquidó. Si es un alta posterior o una licencia, está bien así; '
        + 'si no, falta subir el crudo de alguno de esos meses.',
    };
  }
  if (f.issues.some(i => i.type === 'doceavaAtipica')) {
    return {
      tone: 'warn',
      title: 'Una doceava se sale de la línea de las otras',
      text: 'Puede ser un retroactivo o una liquidación extra. Mirá en la tabla de arriba cuál es el mes y '
        + 'confirmá que el SAC teórico no quede inflado.',
    };
  }
  return {
    tone: 'ok',
    title: 'Salió completo',
    text: f.datos.leidoCrudo === undefined
      ? 'El SAC teórico salió con todos los meses de la ventana. No hay nada para revisar en este legajo.'
      : 'El TOTAL de DATOS es lo que suman sus filas en el crudo y el SAC teórico salió con todos los meses de la '
        + 'ventana. El crudo no trae un total propio, así que esto no dice si Axton lo calculó bien.',
  };
}

/** El badge de la causa principal entra en una línea: la primera oración, sin el punto. */
function tituloCorto(what) {
  const primera = String(what || '').split(/(?<=\.)\s/)[0].replace(/\.$/, '');
  return primera.length > 42 ? `${primera.slice(0, 41)}…` : primera;
}

function renderFichasTab(panel, { fichas, results }) {
  renderFichasPanel(panel, {
    fichas,
    unitLabel: 'legajos',
    estadoDe: f => f.estado,
    noAplica: NO_APLICA_ACUM,
    marcas: MARCAS_ACUM,
    ordenes: [
      { value: 'sacTeorico', label: 'Mayor SAC teórico', compare: (a, b) => (b.mes?.sacTeorico ?? 0) - (a.mes?.sacTeorico ?? 0) },
      { value: 'bruto',      label: 'Mayor bruto (DATOS)', compare: (a, b) => (b.datos.total ?? 0) - (a.datos.total ?? 0) },
      { value: 'legajo',     label: 'Legajo', compare: (a, b) => String(a.unit).localeCompare(String(b.unit), undefined, { numeric: true }) },
      { value: 'nombre',     label: 'Nombre', compare: (a, b) => String(a.name).localeCompare(String(b.name)) },
    ],
    getLabel: f => `${f.unit} — ${f.name}`,
    getAmount: f => f.mes?.sacTeorico ?? null,
    amountLabel: 'Σ SAC teórico',
    onExport: (exportEl) => mountExportMenu(exportEl, results),
  });
}

// ── Dirección C — Planilla (la tabla ancha, con bandas y TOTAL) ──────────────

function renderPlanillaTab(panel, { mesConMov, datos, sinMovCount, mesProceso, results }) {
  const tabsHost = document.createElement('div');
  panel.appendChild(tabsHost);

  initTabs(tabsHost, {
    tabs: [
      { id: 'mes',   label: periodToLabel(mesProceso), render: (p) => renderConceptTable(p, {
          rows: mesConMov, concepts: MES_CONCEPTS, results,
          emptyMessage: 'Ningún legajo tiene movimiento en este período.',
          footnote: `Mostrando ${mesConMov.length} legajo${mesConMov.length === 1 ? '' : 's'} con movimiento en el mes.`
            + (sinMovCount > 0 ? ` El .xlsx incluye además ${sinMovCount === 1 ? 'el legajo' : `los ${sinMovCount} legajos`} sin movimiento, en cero.` : ''),
        }) },
      { id: 'datos', label: 'DATOS (acumulado)', render: (p) => renderConceptTable(p, {
          rows: datos.rows, concepts: DATOS_CONCEPTS, results,
          emptyMessage: 'Sin datos acumulados.',
          footnote: `Mostrando ${datos.rows.length} legajo${datos.rows.length === 1 ? '' : 's'}. Acumulado del año, del crudo más nuevo.`,
        }) },
    ],
  });
}

/** Las dos columnas de identificación, iguales en las dos hojas de la planilla. */
const COLS_IDENTIFICACION = [
  { key: 'legajo', label: 'Legajo',            band: 'Identificación' },
  { key: 'nombre', label: 'Apellido y Nombre', band: 'Identificación' },
];

/** Sólo con crudos de más de una empresa. */
const COL_EMPRESA = { key: 'empresa', label: 'Empresa', band: 'Identificación' };

/**
 * Una hoja de la planilla: oculta las columnas sin valor real, y el resto lo
 * pone la pieza compartida (bandas, base de cálculo, columnas congeladas, TOTAL
 * por columna, buscador, paginación y total de la selección).
 */
function renderConceptTable(panel, { rows, concepts, emptyMessage, footnote, results }) {
  if (rows.length === 0) {
    panel.innerHTML = `<p class="text-muted" style="padding:var(--sp-4);">${esc(emptyMessage)}</p>`;
    return;
  }

  // Un concepto que no se liquidó en el período no se muestra como una columna
  // de ceros: se oculta y se dice cuántos abajo (que un dato no exista ES un
  // resultado válido, y se informa — D-036).
  const shownConcepts = concepts.filter(c => rows.some(r => isVal(r[c.key]) || r.sinLeer?.includes(c.key)));
  const hiddenCols = concepts.length - shownConcepts.length;

  const { searchEl, exportEl } = createResultsToolbar(panel);
  mountExportMenu(exportEl, results);

  // Sin scroller propio: el de la planilla lo arma `enhanceGrid()` alrededor de
  // la tabla, y uno intermedio además se tragaría la nota al pie (D-060).
  const tableHost = document.createElement('div');
  panel.appendChild(tableHost);

  const { tableEl } = renderRubroGrid(tableHost, {
    columns: [...COLS_IDENTIFICACION, ...(rows.some(r => r.empresa) ? [COL_EMPRESA] : []), ...shownConcepts.map(c => ({ ...c, num: true }))],
    rows,
    unitLabel: 'legajos',
    stickyCols: 2,
  });

  const pie = document.createElement('p');
  pie.className = 'text-muted';
  pie.style.cssText = 'font-size:var(--text-sm);padding:var(--sp-2) var(--sp-3);';
  pie.textContent = footnote
    + (hiddenCols > 0 ? ` Se ocultan ${hiddenCols} concepto${hiddenCols === 1 ? '' : 's'} sin valores.` : '');
  panel.appendChild(pie);

  // Sólo el <tbody> (filas de datos) — el <tfoot> es la fila de TOTAL, que
  // queda fuera de paginación y búsqueda (mismo patrón que rendXEe.js) y
  // permite que enhanceGrid() la fije abajo con sticky.
  // `sticky: false` porque los superpoderes de la planilla (sticky, columnas
  // fijas, rótulo de banda anclado) ya se los puso `renderRubroGrid()`.
  wireTableTools(tableEl, {
    rows, getLabel: r => `${r.legajo} — ${r.nombre}`,
    searchEl,
    sticky: false,
  });
}

// ── Export a Excel ─────────────────────────────────────────────────────────────

/** 'YYYY-MM' → 'MM-YYYY' (nombre de hoja/archivo, ej. '07-2026'). */
function toMesAnio(period) {
  const [y, m] = period.split('-');
  return `${m}-${y}`;
}

/**
 * Lo que va a la celda: el concepto que el legajo no tiene sale en 0, como siempre; el que
 * tiene y no se pudo leer sale vacío, porque un 0 ahí es un dato inventado.
 */
const importeXlsx = (row, key) => (row.sinLeer?.includes(key) ? null : row[key] ?? 0);

/** El total de la columna, vacío si le falta algún importe: sumar el resto daría de menos sin que se note. */
const totalXlsx = (rows, key) => (rows.some(r => r.sinLeer?.includes(key))
  ? null : round2(rows.reduce((acc, r) => acc + (r[key] ?? 0), 0)));

export async function exportAcumuladoresToXlsx(results) {
  await loadExcelJS();
  const { mes, datos, mesProceso } = results;

  const wb = new window.ExcelJS.Workbook();
  wb.creator = 'H&A Controles Nómina';
  wb.created = new Date();

  const solidFill = argb => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
  const base = { name: 'Calibri', size: 10 };
  const bold = { ...base, bold: true };
  const GRAY_HDR = 'FFE8E8E8';
  const NUM_FMT  = '#,##0.00';

  const addSheet = (name, concepts, rows) => {
    const ws = wb.addWorksheet(sanitizeSheetName(name));
    ws.columns = [{ width: 10 }, { width: 30 }, ...concepts.map(() => ({ width: 18 }))];

    const hdrRow = ws.addRow(['Legajo', 'Apellido y Nombre', ...concepts.map(c => c.label)]);
    hdrRow.height = 20;
    for (let c = 1; c <= 2 + concepts.length; c++) {
      const cell = hdrRow.getCell(c);
      cell.font      = { ...bold };
      cell.fill      = solidFill(GRAY_HDR);
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      cell.border    = { bottom: { style: 'medium', color: { argb: 'FFB0B0B0' } } };
    }

    for (const r of rows) {
      const dr = ws.addRow([toNumOrText(r.legajo), r.nombre, ...concepts.map(c => importeXlsx(r, c.key))]);
      dr.getCell(1).font = { ...base };
      dr.getCell(2).font = { ...base };
      concepts.forEach((c, i) => {
        const cell = dr.getCell(3 + i);
        cell.font      = { ...base };
        cell.numFmt    = NUM_FMT;
        cell.alignment = { horizontal: 'right' };
      });
    }

    if (rows.length > 0) {
      const totalRow = ws.addRow([null, 'TOTAL', ...concepts.map(c => totalXlsx(rows, c.key))]);
      totalRow.getCell(2).font = { ...bold };
      concepts.forEach((c, i) => {
        const cell = totalRow.getCell(3 + i);
        cell.font   = { ...bold };
        cell.numFmt = NUM_FMT;
        cell.alignment = { horizontal: 'right' };
      });
    }

    ws.views = [{ state: 'frozen', ySplit: 1 }];
    if (rows.length > 0) {
      ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: 2 + concepts.length } };
    }
    return ws;
  };

  addSheet(toMesAnio(mesProceso), MES_CONCEPTS, mes.rows);
  addSheet('DATOS', DATOS_CONCEPTS, datos.rows);

  await downloadWorkbook(wb, `Acumuladores_Ganancias_${toMesAnio(mesProceso)}.xlsx`, { control: 'Acumuladores Ganancias', period: mesProceso });
}

// El legajo es numérico en Axton, pero si viene alfanumérico se escribe como texto.
function toNumOrText(v) {
  const n = Number(v);
  return (v !== '' && !isNaN(n)) ? n : String(v ?? '');
}

// Excel no acepta : \ / ? * [ ] en el nombre de una hoja, ni más de 31 caracteres.
function sanitizeSheetName(name) {
  return String(name).replace(/[:\\/?*[\]']/g, '-').slice(0, 31).trim();
}

// ── Editor de configuración (Paso 2 del wizard) ───────────────────────────────

export function renderAcumuladoresConfigEditor(container, opts = {}) {
  const { config = DEFAULT_ACUMULADORES_CONFIG, openByDefault = true, onChange = () => {} } = opts;
  const current = {
    ...DEFAULT_ACUMULADORES_CONFIG,
    ...config,
    codigos: { ...ACUMULADORES, ...(config.codigos || {}) },
  };

  const editor = document.createElement('details');
  if (openByDefault) editor.open = true;
  editor.style.cssText = 'margin-top:var(--sp-3);padding:var(--sp-3) var(--sp-4);'
    + 'border-radius:var(--radius-md);background:var(--color-bg-subtle);';

  editor.innerHTML = `
    <summary style="cursor:pointer;font-size:var(--text-sm);font-weight:var(--fw-semibold);color:var(--accion);list-style:none;">
      ▸ Régimen y códigos de acumulador
    </summary>
    <div style="margin-top:var(--sp-3);display:flex;gap:var(--sp-5);flex-wrap:wrap;">
      <label style="display:flex;align-items:center;gap:var(--sp-2);cursor:pointer;">
        <input type="radio" name="acum-regimen" value="RG4030" ${current.regimen === 'RG4030' ? 'checked' : ''}>
        <span style="font-size:var(--text-sm);">RG 4030 (semestral)</span>
      </label>
      <label style="display:flex;align-items:center;gap:var(--sp-2);cursor:pointer;">
        <input type="radio" name="acum-regimen" value="RG4003" ${current.regimen === 'RG4003' ? 'checked' : ''}>
        <span style="font-size:var(--text-sm);">RG 4003 (año calendario)</span>
      </label>
    </div>
    <p class="text-muted" style="font-size:var(--text-sm);margin:var(--sp-2) 0 0;">
      Define qué ventana de meses valida la app contra los archivos subidos (no recorta nada: sólo avisa si falta o sobra un mes).
    </p>
    <details style="margin-top:var(--sp-3);">
      <summary style="cursor:pointer;font-size:var(--text-sm);color:var(--color-text-muted);">▸ Códigos de acumulador (avanzado)</summary>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:var(--sp-2);margin-top:var(--sp-2);">
        ${ACCUM_FIELDS.map(f => `
          <label style="display:flex;flex-direction:column;gap:2px;font-size:var(--text-sm);">
            ${esc(f.label)}
            <input type="number" class="form-input" data-acum-code="${f.key}" value="${current.codigos[f.key]}" style="padding:4px 8px;">
          </label>
        `).join('')}
      </div>
    </details>
  `;

  editor.querySelectorAll('input[name="acum-regimen"]').forEach(r => {
    r.addEventListener('change', (e) => {
      if (!e.target.checked) return;
      current.regimen = e.target.value;
      onChange({ ...current, codigos: { ...current.codigos } });
    });
  });

  editor.querySelectorAll('[data-acum-code]').forEach(input => {
    input.addEventListener('change', (e) => {
      const key = e.target.dataset.acumCode;
      const n = Number(e.target.value);
      if (!isNaN(n)) current.codigos = { ...current.codigos, [key]: n };
      onChange({ ...current, codigos: { ...current.codigos } });
    });
  });

  container.appendChild(editor);

  // ── Umbrales de los chequeos de pantalla (Fase 1) ──────────────────────────
  // Visibles y editables directamente por el analista que ejecuta el control
  // (sin gate de PIN — Guillermo prefiere confiar en el equipo de Payroll acá,
  // igual que con "Régimen y códigos" arriba).
  const umbrales = document.createElement('details');
  umbrales.style.cssText = 'margin-top:var(--sp-3);padding:var(--sp-3) var(--sp-4);'
    + 'border-radius:var(--radius-md);background:var(--color-bg-subtle);';
  umbrales.innerHTML = `
    <summary style="cursor:pointer;font-size:var(--text-sm);font-weight:var(--fw-semibold);color:var(--accion);list-style:none;">
      ▸ Umbrales de chequeos (Acumuladores Ganancias)
    </summary>
  `;
  {
    const box = document.createElement('div');
    box.style.marginTop = 'var(--sp-3)';
    // Los bloques de tope previsional y piso de Ganancias existen pero no se
    // muestran: ver EXTRAS_GANANCIAS_HABILITADOS arriba y D-033.
    box.innerHTML = `
        <div style="display:flex;gap:var(--sp-4);flex-wrap:wrap;margin-bottom:var(--sp-3);align-items:flex-end;">
          <label style="display:flex;flex-direction:column;gap:2px;font-size:var(--text-sm);">
            Multiplicador para "doceava atípica"
            <input type="number" step="0.1" min="1" class="form-input" data-acum-salto
              value="${current.saltoGrandeMultiplicador}" style="padding:4px 8px;max-width:120px;">
          </label>
          ${EXTRAS_GANANCIAS_HABILITADOS ? `
            <label style="display:flex;flex-direction:column;gap:2px;font-size:var(--text-sm);">
              Base imponible máxima mensual (dejar vacío = sin chequear)
              <input type="number" class="form-input" data-acum-tope="topeBaseImponible"
                value="${current.topeBaseImponible ?? ''}" style="padding:4px 8px;max-width:220px;">
            </label>
            <label style="display:flex;flex-direction:column;gap:2px;font-size:var(--text-sm);">
              Alícuota jubilación (%)
              <input type="number" step="0.1" min="0" class="form-input" data-acum-tope="alicuotaJubilacion"
                value="${current.alicuotaJubilacion ?? 11}" style="padding:4px 8px;max-width:110px;">
            </label>
            <label style="display:flex;flex-direction:column;gap:2px;font-size:var(--text-sm);">
              Alícuota obra social (%)
              <input type="number" step="0.1" min="0" class="form-input" data-acum-tope="alicuotaObraSocial"
                value="${current.alicuotaObraSocial ?? 3}" style="padding:4px 8px;max-width:110px;">
            </label>
          ` : ''}
        </div>
        <p class="text-muted" style="font-size:var(--text-sm);margin:0 0 var(--sp-3);" data-acum-techos
          ${EXTRAS_GANANCIAS_HABILITADOS ? '' : 'hidden'}></p>
        <div style="display:flex;gap:var(--sp-4);flex-wrap:wrap;">
          ${Object.entries({
            sacTeorico: 'SAC teórico (no calculado, parcial, atípico)',
            reconciliacion: 'Lectura del crudo contra la hoja DATOS',
            cuil: 'CUIL faltante',
            sinMovimiento: 'Sin movimiento en el mes',
            ...(EXTRAS_GANANCIAS_HABILITADOS ? {
              fueraDePatron: 'Fuera de patrón de tributación',
              topes: 'Coherencia de topes',
            } : {}),
          }).map(([key, label]) => `
            <label style="display:flex;align-items:center;gap:var(--sp-2);cursor:pointer;font-size:var(--text-sm);">
              <input type="checkbox" data-acum-check="${key}" ${current.checksEnabled[key] ? 'checked' : ''}>
              ${esc(label)}
            </label>
          `).join('')}
        </div>
        <p class="text-muted" style="font-size:var(--text-sm);margin-top:var(--sp-2);">
          Este reporte existe para armar el SAC teórico desde los acumuladores: los avisos son sobre eso —
          si no se pudo calcular, si quedó armado con menos meses de los que subiste, o si alguna doceava se
          sale de la línea de las otras del mismo legajo.
        </p>
        ${EXTRAS_GANANCIAS_HABILITADOS ? `
          <p class="text-muted" style="font-size:var(--text-sm);margin-top:var(--sp-2);">
            El tope previsional es uno solo y aplica sobre la <strong>base</strong>: jubilación y obra social
            comparten la misma base máxima y se diferencian por la alícuota. Ojo: la cuota del SAC tiene su
            propio tope y este chequeo todavía no lo contempla.
          </p>
          <hr style="border:none;border-top:1px solid var(--color-border);margin:var(--sp-3) 0;">
          <label style="display:flex;flex-direction:column;gap:2px;font-size:var(--text-sm);max-width:260px;">
            Piso de Ganancias — bruto mensual, soltero sin cargas (dejar vacío = no comparar)
            <input type="number" class="form-input" data-acum-piso-ganancias
              value="${current.pisoGananciasMensual ?? ''}" style="padding:4px 8px;">
          </label>
          <p class="text-muted" style="font-size:var(--text-sm);margin-top:var(--sp-2);">
            Referencia visual del gráfico "¿Quién tributa?" — el caso más simple posible, no vale para nadie
            con cónyuge o hijos. Cambia en enero y julio de cada año.
          </p>
        ` : ''}
      `;
      umbrales.appendChild(box);

      const techosEl = box.querySelector('[data-acum-techos]');
      const pintarTechos = () => {
        if (!techosEl) return;
        const base = current.topeBaseImponible;
        if (base === null || base === undefined || isNaN(base)) {
          techosEl.textContent = 'Sin base cargada: el chequeo de topes queda apagado.';
          return;
        }
        const jub = round2(base * ((current.alicuotaJubilacion ?? 11) / 100));
        const os  = round2(base * ((current.alicuotaObraSocial ?? 3) / 100));
        techosEl.textContent = `Techos derivados — jubilación: ${fmtNum(jub)} · obra social: ${fmtNum(os)}.`;
      };
      pintarTechos();

      box.querySelectorAll('[data-acum-tope]').forEach(input => {
        input.addEventListener('change', (e) => {
          const key = e.target.dataset.acumTope;
          const v = e.target.value.trim();
          current[key] = v === '' ? null : Number(v);
          pintarTechos();
          onChange({ ...current, codigos: { ...current.codigos }, checksEnabled: { ...current.checksEnabled } });
        });
      });

      const saltoInput = box.querySelector('[data-acum-salto]');
      saltoInput.addEventListener('change', (e) => {
        const n = Number(e.target.value);
        if (!isNaN(n) && n >= 1) current.saltoGrandeMultiplicador = n;
        onChange({ ...current, codigos: { ...current.codigos }, checksEnabled: { ...current.checksEnabled } });
      });

      box.querySelectorAll('[data-acum-check]').forEach(input => {
        input.addEventListener('change', (e) => {
          const key = e.target.dataset.acumCheck;
          current.checksEnabled = { ...current.checksEnabled, [key]: e.target.checked };
          onChange({ ...current, codigos: { ...current.codigos }, checksEnabled: { ...current.checksEnabled } });
        });
      });

      const pisoGananciasInput = box.querySelector('[data-acum-piso-ganancias]');
      pisoGananciasInput?.addEventListener('change', (e) => {
        const v = e.target.value.trim();
        current.pisoGananciasMensual = v === '' ? null : Number(v);
        onChange({ ...current, codigos: { ...current.codigos }, checksEnabled: { ...current.checksEnabled } });
      });
  }

  container.appendChild(umbrales);
}

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
