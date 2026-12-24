// aceptados.test.js — Los avisos que el liquidador acepta: salen del color y del conteo, y se heredan a otra corrida.
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/aceptados.test.js

import 'fake-indexeddb/auto';
import Dexie from 'dexie';
globalThis.Dexie = Dexie;
globalThis.document = { addEventListener: () => {} };
globalThis.window   = { matchMedia: () => ({ matches: false }), addEventListener: () => {} };

let ok = 0, fail = 0;
function assert(desc, val, detalle) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc, detalle === undefined ? '' : JSON.stringify(detalle)); fail++; }
}

const { avisosAceptables, conAceptados, conMarcas, heredarAceptados, textoAceptado } = await import('./js/controls/aceptados.js');
const { armarPaquete, runM4pDotacion, runM4pVencimientos } = await import('./js/controls/meta4Paquete.js');
const { runAcumuladoresGanancias } = await import('./js/controls/acumuladoresGanancias.js');
const { CONTROL_REGISTRY } = await import('./js/controls/registry.js');
const { safeSummarize } = await import('./js/controls/safeSummarize.js');
const { semaforoTierOf } = await import('./js/controls/semaforo.js');
const { latestResultByControl } = await import('./js/controls/runCompleteness.js');
const { legajosAlertaIncoherente } = await import('./tests/helpers/legajosAlerta.js');

const PERIODO = '2026-11';
const AT = '2026-12-02T15:00:00.000Z';
const resumen = (id, r) => safeSummarize(CONTROL_REGISTRY[id], r);
const color = (id, r) => semaforoTierOf(resumen(id, r));
/** Las marcas de los avisos de `r` (todos, o los que elige `cuales`), como las guarda la pantalla. */
const marcar = (id, r, { cuales = () => true, aceptado = true, nota = '', period = PERIODO, at = AT } = {}) =>
  avisosAceptables(id, r).filter(cuales).map(a => ({ controlId: id, id: a.id, aceptado, alcance: a.alcance, period, nota, at }));
/** Congela todo por dentro: si algo lo cambia, tira. */
const congelar = (x) => { if (x && typeof x === 'object' && !Object.isFrozen(x)) { Object.freeze(x); Object.values(x).forEach(congelar); } return x; };

const pago = (legajo, m) => ({ legajo, fec_pago: `${m}-28 00:00:00`, fec_imputacion: `${m}-01 00:00:00`, columna: 'IMP_NETO', valor: '1000' });
const fase = (l, alta = '2020-01-01') => ({ ID_EMPLEADO: l, FEC_ALTA_EMPLEADO: alta, FEC_BAJA: '' });
const correr = (fn, tablas) => fn([], [], { paquete: armarPaquete(tablas, {}), period: PERIODO, carga: { tablas } });
/** Tres empleados que cobran siempre y los que ingresaron en noviembre sin cobrar. `deMas` cobró octubre y no noviembre. */
const dotacion = (nuevos, { alta = '2026-11-24', deMas = [] } = {}) => correr(runM4pDotacion, {
  acumulado_largo: [...['1', '2', '3'].flatMap(l => [pago(l, '2026-10'), pago(l, PERIODO)]), ...deMas.map(l => pago(l, '2026-10'))],
  fases_alta: [...['1', '2', '3', ...deMas].map(l => fase(l)), ...nuevos.map(l => fase(l, alta))],
  hist_empresas: ['1', '2', '3', ...deMas, ...nuevos].map(l => ({ ID_EMPLEADO: l, FEC_INICIO: nuevos.includes(l) ? alta : '2020-01-01', FEC_FIN: '', ID_EMPRESA: 'A' })),
});

// ── Dotación: el alta sin liquidar ───────────────────────────────────────────
{
  const id = 'm4p_dotacion', r = congelar(dotacion(['101', '102']));
  const avisos = avisosAceptables(id, r);
  assert('dotación: un aviso por alta sin liquidar, que vale por el mes', avisos.length === 2 && avisos.every(a => a.alcance === 'mes')
    && avisos[0].id === '101|2026-11-24' && avisos[0].texto === 'Legajo 101: ingresó el 24/11/2026 y no tiene ningún pago en el mes.', avisos);
  assert('dotación: sin aceptar nada queda igual que siempre', conAceptados(id, r, []) === r && conAceptados(id, r, undefined) === r && color(id, r) === 'error', color(id, r));

  const una = conAceptados(id, r, marcar(id, r, { cuales: a => a.id.startsWith('101|') }));
  assert('dotación: con una de las dos aceptada sigue en rojo por la otra', color(id, una) === 'error' && una.legajosAlerta.join() === '102' && resumen(id, una).unitsWithDiff === 1, una.legajosAlerta);

  const todas = conAceptados(id, r, marcar(id, r, { nota: 'cobran en diciembre' }));
  const s = resumen(id, todas);
  assert('dotación: con las dos aceptadas queda en verde y no cuentan', color(id, todas) === 'ok' && s.unitsWithDiff === 0 && todas.legajosAlerta.length === 0, s);
  assert('dotación: la cuenta de la dotación vuelve a cerrar', todas.cuenta.cuadra === true && todas.cuenta.esperado === todas.cuenta.actual, todas.cuenta);
  assert('dotación: el titular y la fila siguen diciendo que se aceptó', s.headline.includes('2 altas sin liquidar aceptadas por el liquidador')
    && todas.filas.filter(f => /Aceptado por el liquidador el \d\d\/\d\d\/2026: cobran en diciembre\.$/.test(f.obs)).length === 2, s.headline);
  assert('dotación: legajosAlerta sigue coincidiendo con las filas', !legajosAlertaIncoherente(todas), legajosAlertaIncoherente(todas));
  assert('dotación: ya aceptadas, siguen en la lista para poder volver a marcarlas', avisosAceptables(id, todas).map(a => a.id).join() === avisos.map(a => a.id).join());

  const conOtro = dotacion(['101'], { deMas: ['4'] });
  const x = conAceptados(id, conOtro, marcar(id, conOtro));
  assert('dotación: otro hallazgo de verdad mantiene el rojo', color(id, x) === 'error' && x.legajosAlerta.join() === '4' && x.cuenta.cuadra === false, x.legajosAlerta);
  const otraFecha = dotacion(['101'], { alta: '2026-11-10' });
  assert('dotación: si cambió la fecha de alta es otro aviso', conAceptados(id, otraFecha, marcar(id, r)) === otraFecha);

  const vieja = structuredClone(r);
  vieja.filas.forEach(f => { delete f.alta; });
  assert('dotación: una corrida vieja, sin la fecha guardada aparte, se acepta igual',
    avisosAceptables(id, vieja).map(a => a.id).join() === avisos.map(a => a.id).join() && color(id, conAceptados(id, vieja, marcar(id, vieja))) === 'ok');
}

// ── Vencimientos: el cliente sin contratos ───────────────────────────────────
{
  const id = 'm4p_vencimientos';
  const vencimientos = (fases_alta) => correr(runM4pVencimientos, { acumulado_largo: [pago('1', PERIODO)], hist_contratos: [], fases_alta });
  const r = congelar(vencimientos([fase('1')]));
  const [aviso, ...mas] = avisosAceptables(id, r);
  assert('vencimientos: un aviso solo, que vale para el cliente', aviso?.alcance === 'cliente' && mas.length === 0 && color(id, r) === 'warn', aviso);
  const a = conAceptados(id, r, marcar(id, r, { nota: 'no usa contratos a plazo' }));
  assert('vencimientos: aceptado queda en verde y lo sigue diciendo', color(id, a) === 'ok'
    && resumen(id, a).headline.includes('Sin ningún contrato cargado en Meta4. Aceptado por el liquidador el'), resumen(id, a));
  assert('vencimientos: ya no lo repite entre lo que no se miró', !a.sinMirar.some(t => t.includes('contratos')), a.sinMirar);

  const conVencido = { ...r, filas: [{ legajo: '1', alerta: true, obs: 'inventada' }], legajosAlerta: ['1'], conteos: { ...r.conteos, evaluados: 1, alertas: 1 } };
  assert('vencimientos: con un vencimiento de verdad sigue en amarillo, que es su techo', color(id, conAceptados(id, conVencido, marcar(id, conVencido))) === 'warn');
  const nadie = vencimientos([]);
  assert('vencimientos: si no se miró a nadie no hay nada que aceptar', avisosAceptables(id, nadie).length === 0 && color(id, conAceptados(id, nadie, marcar(id, r))) === 'unchecked');
}

// ── Acumuladores Ganancias: el que no está en el último crudo ────────────────
{
  const id = 'acumuladores_ganancias';
  const fila = (mes, legajo, nombre, operacion, valor) => ({ _period: mes, legajo, apellido_nombre: nombre, cuil: '', nro: 1100, acumulador: '', operacion, valor, empresa: '' });
  const de = (mes, legajo, nombre) => [fila(mes, legajo, nombre, 'SUMA', mes === PERIODO ? 1500000 : 1200000), fila(mes, legajo, nombre, '', 300000)];
  const r = congelar(runAcumuladoresGanancias([...de('2026-10', '1', 'SANGUINETTI JAVIER'), ...de(PERIODO, '1', 'SANGUINETTI JAVIER'),
    ...de('2026-10', '2', 'ALBELLA GUSTAVO'), ...de('2026-10', '3', 'SILVA SANTIAGO')], [], { period: PERIODO }));
  const avisos = avisosAceptables(id, r);
  assert('acumuladores: un aviso por empleado, que vale por el año', avisos.length === 2 && avisos.every(a => a.alcance === 'año')
    && avisos[0].texto === 'Legajo 2, ALBELLA GUSTAVO: está en el crudo de Octubre 2026 y no en el de Noviembre 2026.', avisos);
  assert('acumuladores: sin aceptar está en amarillo', color(id, r) === 'warn', color(id, r));
  const uno = conAceptados(id, r, marcar(id, r, { cuales: a => a.id.startsWith('2|') }));
  assert('acumuladores: con uno aceptado sigue en amarillo por el otro', color(id, uno) === 'warn' && uno.ausentes.length === 1, uno.ausentes);
  const todos = conAceptados(id, r, marcar(id, r));
  const antes = resumen(id, r), s = resumen(id, todos);
  const sinAusentes = runAcumuladoresGanancias([...de('2026-10', '1', 'SANGUINETTI JAVIER'), ...de(PERIODO, '1', 'SANGUINETTI JAVIER')], [], { period: PERIODO });
  assert('acumuladores: con los dos aceptados queda como si no faltara nadie (sin color)', color(id, todos) === 'info' && color(id, sinAusentes) === 'info',
    [color(id, todos), resumen(id, sinAusentes).headline]);
  assert('acumuladores: lo aceptado sigue en el titular y como observación menor', s.headline.includes('2 legajos de crudos anteriores que no están en el último, aceptados por el liquidador')
    && todos.checks.issues.filter(i => i.aceptado && i.sev === 'minor').length === 2, [antes.headline, s.headline]);
}

// ── Lo que no se acepta ──────────────────────────────────────────────────────
assert('otro control no tiene avisos para aceptar', avisosAceptables('brutos', { rows: [] }).length === 0);
assert('una corrida con error, rota o vacía no tiene avisos y no se cae', [{ error: 'x' }, { roto: true }, null, undefined, {}]
  .every(r => Object.keys(CONTROL_REGISTRY).every(id => avisosAceptables(id, r).length === 0 && conAceptados(id, r, [{ controlId: id, id: 'x', aceptado: true, at: AT }]) === r)));
assert('el texto lleva la fecha y la nota, y sin nota no deja dos puntos', textoAceptado({ at: AT, nota: 'va en diciembre.' }) === 'Aceptado por el liquidador el 02/12/2026: va en diciembre.'
  && textoAceptado({ at: AT, nota: '' }) === 'Aceptado por el liquidador el 02/12/2026.');

// ── La herencia ──────────────────────────────────────────────────────────────
{
  const m = (extra) => ({ controlId: 'm4p_dotacion', id: 'a', aceptado: true, alcance: 'mes', period: PERIODO, nota: '', at: AT, ...extra });
  const hereda = (marcas, period) => heredarAceptados(marcas.map(x => ({ aceptados: [x] })), { period }).length;
  assert('herencia mes: sólo el mismo mes', hereda([m()], PERIODO) === 1 && hereda([m()], '2026-12') === 0);
  assert('herencia año: el mismo año y nada más', hereda([m({ alcance: 'año' })], '2026-12') === 1 && hereda([m({ alcance: 'año' })], '2027-01') === 0);
  assert('herencia cliente: siempre', hereda([m({ alcance: 'cliente' })], '2028-05') === 1);
  const despues = m({ alcance: 'cliente', aceptado: false, at: '2026-12-03T00:00:00.000Z' });
  assert('«volver a marcar» corta la herencia, en cualquier orden', hereda([m({ alcance: 'cliente' }), despues], '2027-01') === 0 && hereda([despues, m({ alcance: 'cliente' })], '2027-01') === 0);
  assert('volver a marcar otro mes no toca la marca de este', hereda([m(), m({ period: '2026-12', aceptado: false, at: '2026-12-20T00:00:00.000Z' })], PERIODO) === 1);
  assert('conMarcas: una sola marca por aviso', conMarcas([m(), m({ id: 'b' })], [m({ aceptado: false })]).map(x => `${x.id}${x.aceptado}`).join() === 'btrue,afalse');
  const deEmpresa = (empresas, nueva) => heredarAceptados([{ empresas, aceptados: [m()] }], { period: PERIODO, empresas: nueva }).length;
  assert('sólo hereda entre corridas de las mismas empresas', deEmpresa(['A', 'B'], ['B', 'A']) === 1 && deEmpresa(['A'], ['B']) === 0 && deEmpresa(['A'], undefined) === 0);
  assert('una corrida sin la lista no hereda nada', heredarAceptados([{}, { aceptados: null }], { period: PERIODO }).length === 0);
}

// ── Con la base ──────────────────────────────────────────────────────────────
{
  const db = await import('./js/db.js');
  const { buildSeedExport } = await import('./js/seed/exportSeed.js');
  const clienteId = await db.createClient('Club Atlético Banfield', '', { code: 'BANFIELD' });
  await db.createClient('Taladro', '', { code: 'TALADRO' });
  const r = dotacion(['101']), id = 'm4p_dotacion';
  const guardar = (extra = {}) => db.saveCompleteControlRun({ clientCode: 'BANFIELD', period: PERIODO, selectedControls: [id], results: [{ controlId: id, results: r }], ...extra });
  const colorDe = async (runId) => color(id, (await db.getControlRunResults(runId))[0].results);
  const primera = await guardar(), vecina = await guardar();
  await db.updateRunAceptados(primera, act => conMarcas(act, marcar(id, r)));
  assert('base: la corrida aceptada sale del rojo y la otra ya guardada no cambia sola', await colorDe(primera) === 'ok' && await colorDe(vecina) === 'error');
  assert('base: el resultado guardado queda como lo calculó el control', (await db.db.controlRunResults.where('controlRunId').equals(primera).first()).results.legajosAlerta.join() === '101');

  const delMes = async () => latestResultByControl(await Promise.all((await db.getControlRuns('BANFIELD')).map(async run => ({ run, rows: await db.getControlRunResults(run.id) }))), { registry: CONTROL_REGISTRY }).get(id);
  assert('base: el inicio mira la última corrida, que sigue en rojo', (await delMes()).tier === 'error');
  await db.updateRunAceptados(vecina, act => conMarcas(act, marcar(id, r)));
  assert('base: aceptado en la última, el mes sale del rojo', (await delMes()).tier === 'ok');

  const tercera = await guardar();
  assert('base: la corrida siguiente del mes nace con lo aceptado y dice de qué mes viene', await colorDe(tercera) === 'ok' && (await db.getControlRun(tercera)).aceptados[0].period === PERIODO);
  assert('base: ni otro mes, ni otro cliente, ni una corrida sin ese control lo heredan', !(await db.getControlRun(await guardar({ period: '2026-12' }))).aceptados
    && !(await db.getControlRun(await guardar({ clientCode: 'TALADRO' }))).aceptados && !(await db.getControlRun(await guardar({ selectedControls: ['brutos'], results: [] }))).aceptados);
  await db.updateRunAceptados(tercera, act => conMarcas(act, marcar(id, r, { aceptado: false, at: '2026-12-04T00:00:00.000Z' })));
  assert('base: volver a marcar devuelve el rojo, y la próxima no lo hereda', await colorDe(tercera) === 'error' && await colorDe(await guardar()) === 'error');

  await db.updateControlRun(primera, { isDefinitive: true });
  const error = await db.updateRunAceptados(primera, () => []).catch(e => e);
  assert('base: con la corrida revisada no deja cambiar nada y dice qué hacer', /primero volvela a borrador/.test(error?.message) && (await db.getControlRun(primera)).aceptados.length === 1, error?.message);

  assert('base: lo aceptado no viaja en la cartera exportada', !JSON.stringify(await buildSeedExport()).includes('aceptad'));
  const respaldo = structuredClone(await db.exportDbBackup());
  await db.deleteClient(clienteId);
  assert('base: borrar el cliente se lleva lo aceptado', (await db.db.controlRuns.toArray()).every(x => !x.aceptados));
  await db.importDbBackup(respaldo);
  assert('base: el respaldo lo lleva y lo devuelve', await colorDe(primera) === 'ok' && (await db.getControlRun(primera)).aceptados.length === 1);
}

console.log(`\n${ok} ✓  ${fail} ✗`);
process.exit(fail ? 1 : 0);
