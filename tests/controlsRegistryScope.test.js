// controlsRegistryScope.test.js — Test de scope/scopeMeta/appliesWhen (T4 de PLAN_v2.md)
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/controlsRegistryScope.test.js
//
// Cubre la forma de cada entrada del registry (scope/scopeMeta/appliesWhen
// existen y tienen el tipo correcto) y que appliesWhen en sí — el predicado
// fino sobre atributos del cliente — sigue siendo un no-op en los 11
// controles. La clasificación real por scope (quién ve qué control) se
// prueba aparte en tests/controlsScope.test.js — ver
// specs/segmentacion-controles-por-cliente.md.
//
// registry.js importa (transitivamente) módulos de UI que registran un
// listener a nivel de módulo (ej. exportMenu.js) — necesitan un `document`
// mínimo para poder importarse fuera del navegador. No se ejercita nada de
// esos módulos acá, solo hace falta que el import no reviente.
globalThis.document = { addEventListener: () => {} };

const { CONTROL_REGISTRY } = await import('./js/controls/registry.js');

let ok = 0, fail = 0;
function assert(desc, val) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc); fail++; }
}

const controls = Object.values(CONTROL_REGISTRY);
// T9: se agregó "agrupadores" (11º control, el viejo cruce por agrupadores
// reimplementado como control del registry — ver specs/plan-v2-t9-t10.md).
// D-021: se agregó "acreditaciones_reporte" (12º), el primer control sobre un
// archivo de Axton — ver specs/control-acreditaciones-axton.md.
// D-023: se agregaron "variaciones_sueldos" y "variaciones_conceptos" (13º y 14º),
// los primeros que cruzan el Tabulado contra el Tabulado de otro período — ver
// specs/reporte-variaciones-opmobility.md.
// Se agregó "acumuladores_ganancias" (15º), segundo control sobre un archivo de
// Axton — ver specs/control-acumuladores-ganancias.md.
// Se agregó "finadiet_asiento" (16º), el asiento contable de remuneraciones de
// FINADIET — ver specs/finadiet-asiento-remuneraciones.md.
// Se agregó "pop_variaciones" (17º), la variación entre quincenas de OPmobility
// Pilar: el primero que cruza dos Tabulados de AXTON entre sí — ver
// specs/control-variacion-quincenas-pop.md.
// Se agregó "conta_desglosada" (18º), la Contabilidad Desglosada + Asiento de
// COTY: el primero que arma un asiento desde un Tabulado de AXTON — ver
// specs/conta-desglosada-asiento.md.
// Se agregó "control_netos" (19º), el Control de Netos de Sportline: el primero
// que reconstruye un recibo teórico en vez de cruzar dos archivos — ver
// specs/spec-control-netos.md.
// D-070: se agregó "novedades_importador" (20º), el generador del importador de
// novedades de Axton — el primero que arma un archivo para SUBIR a un sistema en
// vez de un entregable para leer. Ver specs/familia-novedades-axton.md.
// D-070: y "novedades_liquidacion" (21º), el que cierra ese circuito cruzando el
// importador contra el Tabulado de Axton y el reporte de Totales de Concepto.
// Se agregó "saldo_vacaciones" (22º), el Saldo de vacaciones de COTY: el segundo
// "Generar Reporte" de Axton para COTY y el primero que junta dos reportes de
// Axton (Vacaciones y Liquidaciones) sin Tabulado — ver
// specs/saldo-vacaciones-coty.md.
// Se agregó "gtn_gsma" (23º), el GTN de GSMA desde el Tabulado de Axton: el
// primero que reemplaza un informe que armaba Meta4 — ver specs/gtn-gsma-axton.md.
// Se agregó "neteo_asiento_marval" (24º), el Neteo del asiento de Marval: arma
// el asiento desde la Contabilidad Desglosada y netea Debe contra Haber — ver
// specs/neteo-asiento-marval.md.
// Se agregó "piano_asiento" (33º), el Asiento Piano: arma el asiento de sueldos
// de Piano desde el Totales de Concepto de Axton — ver specs/asiento-piano.md.
// Se agregó "m4p_aportes" (34º), el 02 Aportes con tope del paquete de Meta4 —
// ver specs/importador-paquete-meta4.md §12.
// Se agregaron "m4p_aportes_sac", "m4p_siradig", "m4p_cargas_familia" y
// "m4p_parametros_vigencia", los controles 03, 13, 14 y 19 del paquete de Meta4
// (spec §13), y "m4p_novedades", "m4p_forzados" y "m4p_desglosada", los 09, 11
// y 22 (spec §14): 35º a 41º.
// Se agregaron "m4p_contribuciones", "m4p_ausentismo", "m4p_planilla_novedades",
// "m4p_planilla_ausencias" y "m4p_acreditacion", los 08, 12, 10, 12 (planilla) y 20: 42º a 46º.
// Se agregó "reporte_oxbow" (47º), el Reporte Oxbow de COPETRO: controla el CSV
// que se sube al portal de Oxbow contra los totales de la preliquidación, sin
// Tabulado.
// Se agregó "planilla_perfumistas" (48º), la Planilla del Sindicato de
// Perfumistas de COTY: arma desde el Tabulado de Axton el .xls que se sube al
// portal del sindicato — ver specs/planilla-sindicato-perfumistas-coty.md.
// Se agregaron "m4p_sac", "m4p_concepto_falta" y "m4p_aumento_sin_retro", los 23,
// 24 y 25 del paquete de Meta4 (D-180): 49º a 51º.
// Se agregó "m4p_ganancias", el 26 del paquete, con Axton (D-186) y con Meta4 (D-187): 52º.
// Se agregaron "m4p_ganancias_impuesto" y "m4p_ganancias_variaciones", el 27 y el 28, con Axton (D-188) y con Meta4 (D-189): 53º y 54º.
assert('el registry tiene los 10 de siempre + agrupadores (T9) + acreditaciones (D-021) + las 2 de variaciones (D-023) + acumuladores ganancias + el asiento de FINADIET + la variación entre quincenas de POP + la contabilidad desglosada de COTY + el Control de Netos + el generador de importador de novedades + Novedades vs Liquidación + el Saldo de vacaciones de COTY + el GTN de GSMA + el Neteo del asiento de Marval + los 9 del paquete de Meta4 + el Asiento Piano + los 4 fiscales del paquete (03, 13, 14 y 19) + 09, 11 y 22 + los 5 de contribuciones, ausentismo, planillas y acreditación + el Reporte Oxbow de COPETRO + la Planilla del Sindicato de Perfumistas de COTY + el SAC recalculado, el concepto que falta y el aumento sin retroactivo',
  controls.length === 54);

for (const c of controls) {
  assert(`${c.id}: tiene scope`, typeof c.scope === 'string');
  assert(`${c.id}: tiene scopeMeta (objeto)`, typeof c.scopeMeta === 'object' && c.scopeMeta !== null);
  assert(`${c.id}: appliesWhen es función`, typeof c.appliesWhen === 'function');
}

// Comportamiento a preservar: para un cliente sin atributos especiales, los
// 10 controles siguen aplicando exactamente igual que antes de T4.
const clienteSinAtributos = { code: 'GENERICO', attributes: {} };
for (const c of controls) {
  assert(`${c.id}: aplica a un cliente sin atributos especiales (default no-op)`, c.appliesWhen(clienteSinAtributos) === true);
}

// Ningún control real quedó atado todavía a pluriempleo/paymentUsd/holding —
// son ejemplos de predicado documentados para cuando exista un control real
// que los necesite (ver ARCHITECTURE.md §4), no ataduras inventadas hoy.
const clienteConTodosLosAtributos = { code: 'CON_TODO', attributes: { pluriempleo: true, paymentUsd: true, holding: true, retroactividad: true } };
for (const c of controls) {
  assert(`${c.id}: sigue aplicando igual aunque el cliente tenga todos los atributos activados`, c.appliesWhen(clienteConTodosLosAtributos) === true);
}

// ── group.primary — qué selecciona "Seleccionar todos" (D-040) ───────────────
// El botón del Paso 1 filtra por `!ctrl.group || ctrl.group.primary`. Antes
// infería la intención de `group.mode === 'Controlar'`, y como el registry
// tiene cinco modes distintos, un cliente cuyos controles no usan ese string
// —POF ('Sueldos'/'Conceptos'), Axton ('Generar Reporte')— se quedaba con el
// botón sin efecto. Estos asserts fallan si alguien agrega un grupo nuevo y se
// olvida de declarar cuál es su variante principal.
const groups = new Map();
for (const c of controls) {
  if (!c.group) continue;
  if (!groups.has(c.group.id)) groups.set(c.group.id, []);
  groups.get(c.group.id).push(c);
}

for (const [groupId, variants] of groups) {
  assert(`grupo "${groupId}": al menos una variante marcada primary`,
    variants.some(c => c.group.primary === true));
}

// Simula el filtro del botón sobre el registry entero.
const seleccionables = controls.filter(c => !c.group || c.group.primary);
const seleccionablesIds = new Set(seleccionables.map(c => c.id));

// Las variantes "Generar Reporte" de Brutos/GS Pers/NR quedan afuera: son el
// entregable, no el control, y el control gemelo ya está seleccionado.
for (const id of ['brutos_reporte', 'gs_pers_reporte', 'nr_reporte']) {
  assert(`"Seleccionar todos" NO incluye ${id} (es la variante entregable)`,
    !seleccionablesIds.has(id));
}

// Los que antes quedaban afuera por no llamarse 'Controlar'.
for (const id of ['variaciones_sueldos', 'variaciones_conceptos', 'acreditaciones_reporte']) {
  assert(`"Seleccionar todos" incluye ${id} (antes quedaba afuera)`,
    seleccionablesIds.has(id));
}

// Un control sin grupo (no tiene variantes) siempre entra.
const sinGrupo = controls.filter(c => !c.group);
assert('hay controles sin grupo y todos entran en "Seleccionar todos"',
  sinGrupo.length > 0 && sinGrupo.every(c => seleccionablesIds.has(c.id)));

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail) process.exit(1);
