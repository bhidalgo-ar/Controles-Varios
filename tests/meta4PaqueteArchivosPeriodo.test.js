// meta4PaqueteArchivosPeriodo.test.js — Cableado de los controles 08, 10, 12 y 20
// del paquete Meta4 (specs/importador-paquete-meta4.md §15): registry, necesidades,
// archivos del período, parámetros y semáforo. La cuenta de cada control está en
// sus propios tests (meta4PaqueteContribuciones, Ausentismo, Planillas, Acreditacion).
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/meta4PaqueteArchivosPeriodo.test.js
//
// Datos inventados: legajos 1 y 2, importes redondos.

import 'fake-indexeddb/auto';
import Dexie from 'dexie';
globalThis.Dexie = Dexie;
globalThis.document = { addEventListener: () => {} };
globalThis.window   = { matchMedia: () => ({ matches: false }), addEventListener: () => {} };
globalThis.XLSX = await import('xlsx');

const M = await import('./js/controls/meta4Paquete.js');
const { armarPaquete, evaluarNecesidades, NECESIDADES, ARCHIVOS_PERIODO } = M;
const { CONTROL_REGISTRY } = await import('./js/controls/registry.js');
const { semaforoTierOf } = await import('./js/controls/semaforo.js');
const { PARAM_DEFS, parametroValido, resolverParametros } = await import('./js/controls/meta4Parametros.js');
const { PAQUETE_TABLAS } = await import('./js/parsers/meta4PaqueteParser.js');

let ok = 0, fail = 0;
function assert(desc, val, detalle) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc, detalle !== undefined ? `\n    ${JSON.stringify(detalle)}` : ''); fail++; }
}

const IDS = ['m4p_contribuciones', 'm4p_ausentismo', 'm4p_planilla_novedades', 'm4p_planilla_ausencias', 'm4p_acreditacion'];
const fila = (legajo, pago, columna, valor) => ({
  legajo, fec_pago: `${pago} 00:00:00`, fec_imputacion: `${pago} 00:00:00`, columna, valor: String(valor), sociedad: 'S1', tp_pago: '1',
});
const conc = (id, nombre, col) => ({ ID_CONCEPTO: String(id), NOMBRE_LARGO: nombre, N_ACUMULADO: col });
const tablas = {
  acumulado_largo: [fila('1', '2026-11-30', 'IMP_NETO', 1000), fila('2', '2026-11-30', 'IMP_NETO', 2000)],
  conceptos: [conc(9000, 'LIQUIDO', 'IMP_NETO')],
  val_incidencia: [],
};
const carga = { tablas };
const paquete = armarPaquete(tablas, {});
const PERIODO = '2026-11';

// ── Integración ──────────────────────────────────────────────────────────────

assert('registry: los cinco controles están, son del paquete y traen run, summarize y render',
  IDS.every(id => CONTROL_REGISTRY[id]?.paquete && ['run', 'summarize', 'renderResults'].every(k => typeof CONTROL_REGISTRY[id][k] === 'function')));
assert('necesidades: cada control del registry tiene las suyas', IDS.every(id => NECESIDADES[id]));
assert('archivos: todo tipo de archivo que declara un control lo sabe pedir la pantalla',
  IDS.every(id => (NECESIDADES[id].archivos || []).every(k => ARCHIVOS_PERIODO[k]?.label && ARCHIVOS_PERIODO[k]?.acepta)));
assert('archivos: la planilla la piden el 10 y el 12 de la planilla, y el archivo del banco el 20',
  NECESIDADES.m4p_planilla_novedades.archivos.includes('planilla') && NECESIDADES.m4p_planilla_ausencias.archivos.includes('planilla')
    && NECESIDADES.m4p_acreditacion.archivos.includes('acreditacion') && !NECESIDADES.m4p_contribuciones.archivos.length);
assert('paquete: las tablas nuevas están declaradas',
  ['val_convenio', 'hist_convenios', 'val_sindicato', 'hist_sindicato', 'empleados', 'tipos_ausentismo'].every(t => PAQUETE_TABLAS[t]?.extra));

// ── Qué puedo correr: el archivo que falta lo completa el analista ──────────

{
  const sin = evaluarNecesidades('m4p_acreditacion', carga, paquete, PERIODO, {});
  assert('20 sin archivo: necesita un dato (no "no puede"), pide el archivo del banco y no el neto',
    sin.estado === 'necesita_dato' && sin.pide.join() === 'archivos' && sin.faltanArchivos.join() === 'acreditacion', sin);
  const con = evaluarNecesidades('m4p_acreditacion', carga, paquete, PERIODO, { acreditacion: [{ nombre: 'a.txt', bytes: new Uint8Array([48]) }] });
  assert('20 con archivo: ya no pide nada', con.estado !== 'necesita_dato' && con.faltanArchivos.length === 0, con);
  const planilla = evaluarNecesidades('m4p_planilla_novedades', carga, paquete, PERIODO, { planilla: [] });
  assert('10 sin planilla: necesita un dato', planilla.estado === 'necesita_dato' && planilla.faltanArchivos.join() === 'planilla', planilla);
  const sinTabla = evaluarNecesidades('m4p_planilla_novedades', { tablas: { acumulado_largo: tablas.acumulado_largo } }, paquete, PERIODO, {});
  assert('10 sin una tabla del paquete: no puede (no se pide el archivo antes que la tabla)', sinTabla.estado === 'no_puede', sinTabla);
  const e08 = evaluarNecesidades('m4p_contribuciones', carga, paquete, PERIODO, {});
  assert('08 corre con el paquete mínimo y dice lo que no mira (listo con menos)', e08.estado === 'listo_con_menos' && e08.sinMirar.length > 0, e08);
  const e12 = evaluarNecesidades('m4p_ausentismo', carga, paquete, PERIODO, {});
  assert('12 (base) corre con el paquete mínimo', ['listo', 'listo_con_menos'].includes(e12.estado), e12);
  const e01 = evaluarNecesidades('m4p_netos', { tablas }, paquete, PERIODO, {});
  assert('un control sin archivos declarados no los pide', e01.faltanArchivos.length === 0);
}

// ── Correr desde el registry, como lo hace la pantalla ───────────────────────

{
  const corre = (id, extra = {}) => CONTROL_REGISTRY[id].run([], [], { paquete, period: PERIODO, carga, clientCode: 'BANFIELD', archivos: {}, ...extra });
  const r20 = corre('m4p_acreditacion');
  assert('20 sin archivo: no corrió, y lo dice', /Sin controlar/.test(r20.error || '') && /archivo/.test(r20.error), r20.error);
  const r10 = corre('m4p_planilla_novedades');
  assert('10 sin planilla: no corrió, y lo dice', /Sin controlar/.test(r10.error || '') && /planilla/i.test(r10.error), r10.error);
  const r10b = corre('m4p_planilla_novedades', { archivos: { planilla: [{ nombre: 'planilla.xlsx', bytes: new Uint8Array([1, 2, 3]) }] } });
  assert('10 de un cliente sin formato cargado: no corrió y dice que no tiene formato (no adivina)', /formato/.test(r10b.error || ''), r10b.error);
  const r08 = corre('m4p_contribuciones');
  const r12 = corre('m4p_ausentismo');
  assert('08 y 12 (base) devuelven resultado con conteos y sin error', !r08.error && r08.conteos && !r12.error && r12.conteos, { r08: r08.error, r12: r12.error });
  for (const id of ['m4p_contribuciones', 'm4p_ausentismo']) {
    const s = CONTROL_REGISTRY[id].summarize(corre(id));
    assert(`${id}: el resumen se arma y trae título propio`, s.headline && !/undefined/.test(s.headline), s.headline);
  }
}

// ── Semáforo: ningún legajo comparable = sin controlar (Guille, 05/12 y 09/12/2026, D-118) ──────────

{
  const res = { controlId: 'm4p_acreditacion', filas: [], notas: [], conteos: { evaluados: 2, alertas: 0 }, sinComparables: true };
  const s = CONTROL_REGISTRY.m4p_acreditacion.summarize(res);
  assert('sinComparables sale «sin controlar»: ni verde ni rojo', semaforoTierOf(s) === 'unchecked', s);
  assert('sinComparables con legajos marcados sigue rojo: manda lo que encontró', semaforoTierOf(CONTROL_REGISTRY.m4p_acreditacion.summarize({ ...res, conteos: { evaluados: 2, alertas: 1 }, legajosAlerta: ['1'], filas: [{ legajo: '1', alerta: true }] })) === 'error');
  const bien = CONTROL_REGISTRY.m4p_acreditacion.summarize({ ...res, sinComparables: false });
  assert('con legajos comparados y sin diferencias, verde', semaforoTierOf(bien) === 'ok', bien);
}

// ── Parámetros ───────────────────────────────────────────────────────────────

{
  assert('parámetros: los de los módulos están en PARAM_DEFS y declaran un control que existe',
    ['sindical_convenio_antes_que_sindicato', 'no_son_ausencia', 'planilla_versiones', 'planilla_no_son_ausencia', 'sin_acreditacion']
      .every(k => PARAM_DEFS[k] && PARAM_DEFS[k].controles.every(c => CONTROL_REGISTRY[c])));
  assert('parámetros: los tipos nuevos validan (opcion y conceptos)',
    parametroValido('planilla_versiones', 'la_ultima_reemplaza') && !parametroValido('planilla_versiones', 'cualquiera')
      && parametroValido('planilla_no_son_ausencia', [1091, 4530]) && !parametroValido('planilla_no_son_ausencia', ['x']));
  const r = resolverParametros({ cliente: { planilla_versiones: 'la_ultima_reemplaza', planilla_no_son_ausencia: [1091] } });
  assert('parámetros: se resuelven desde el cliente sin avisos', r.avisos.length === 0 && r.valores.planilla_versiones === 'la_ultima_reemplaza', r);
  assert('el neto por concepto también lo usa el 20 (el parámetro de la empresa pisa al del cliente)', PARAM_DEFS.neto_por_concepto.controles.includes('m4p_acreditacion'));
}

console.log(`\n${ok} ✓  ${fail} ✗`);
process.exit(fail ? 1 : 0);
