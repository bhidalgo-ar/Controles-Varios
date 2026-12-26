// meta4PaqueteV3.test.js — Lo que cambió con la v3 del script de controles en los
// controles del paquete Meta4, y los parámetros por cliente
// (specs/importador-paquete-meta4.md §12). Un caso por regla nueva y uno por
// parámetro. Correr desde la raíz del proyecto:
//   node --input-type=module < tests/meta4PaqueteV3.test.js
//
// Datos inventados: legajos 1 a 12, empresas A y B, sociedad S1, importes redondos.

import 'fake-indexeddb/auto';
import Dexie from 'dexie';
globalThis.Dexie = Dexie;   // la base del navegador, para el seed de punta a punta (auditoría 2)
globalThis.document = { addEventListener: () => {} };
globalThis.window   = { matchMedia: () => ({ matches: false }), addEventListener: () => {} };

const {
  armarPaquete: _armarPaquete, evaluarNecesidades, columnasDe,
  runM4pNetos, runM4pAportes, runM4pVacaciones, runM4pBancarios, runM4pDotacion, summarizeM4pDotacion,
  runM4pSobregiros, runM4pNetosImposibles, runM4pNegativos,
  summarizeM4pNetos, summarizeM4pAportes, renderM4pSobregirosResults,
  runM4pVencimientos, summarizeM4pVencimientos, summarizeM4pVacaciones, summarizeM4pBancarios, summarizeM4pSobregiros,
  summarizeM4pNetosImposibles, renderM4pNetosImposiblesResults, renderM4pVencimientosResults,
} = await import('./js/controls/meta4Paquete.js');
const {
  PARAM_DEFS, PARAMETROS_CONFIG_ID, resolverParametros, usarParametro, parametrosDistintos, parametroValido, textoValor,
  parametrosParaSeed,
} = await import('./js/controls/meta4Parametros.js');
const { semaforoTierOf } = await import('./js/controls/semaforo.js');
const { leerCarga, PAQUETE_TABLAS } = await import('./js/parsers/meta4PaqueteParser.js');

let ok = 0, fail = 0;
function assert(desc, val, detalle) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc, detalle !== undefined ? `\n    ${JSON.stringify(detalle)}` : ''); fail++; }
}

// Cada corrida que arma este test pasa por la regla de `legajosAlerta` (tests/helpers/legajosAlerta.js).
const { legajosAlertaIncoherente, corridasRevisadas } = await import('./tests/helpers/legajosAlerta.js');
const { vigilar, sinDeclarar } = await import('./tests/helpers/tablasLeidas.js');
const armarPaquete = (...a) => vigilar(_armarPaquete(...a));
const revisar = (corrida) => {
  const { res: r, tablas } = sinDeclarar(corrida);
  if (tablas.length) assert(`${r.controlId} declara todas las tablas que lee`, false, tablas);
  const problema = legajosAlertaIncoherente(r);
  if (problema) assert(`legajosAlerta de ${r?.controlId || 'un control'} coincide con sus alertas`, false, problema);
  return r;
};
const cerca = (a, b) => Math.abs(a - b) < 1e-6;

const fila = (legajo, pago, imput, columna, valor, extra = {}) => ({
  legajo, fec_pago: `${pago} 00:00:00`, fec_imputacion: `${imput} 00:00:00`, columna, valor: String(valor), ...extra,
});
const mes = (legajo, m, columna, valor, extra = {}) => fila(legajo, `${m}-28`, `${m}-01`, columna, valor, extra);
const correr = (fn, tablas, { period = '2026-11', ...opts } = {}) =>
  revisar(() => fn([], [], { paquete: armarPaquete(tablas, opts), period, carga: { tablas } }));
const porLegajo = (r) => Object.fromEntries(r.filas.map(x => [x.legajo, x]));
const hist = (legs, empresa = 'A') => legs.map(l => ({ ID_EMPLEADO: l, FEC_INICIO: '2020-01-01 00:00:00', FEC_FIN: '', ID_EMPRESA: empresa }));

// CBU armado con sus dígitos verificadores (no se escribe entero: el chequeo de
// datos sensibles frena 22 dígitos seguidos en cualquier archivo).
function armarCbu(bloque1, bloque2) {
  const d1 = bloque1.split('').map(Number), d2 = bloque2.split('').map(Number);
  const s1 = [7, 1, 3, 9, 7, 1, 3].reduce((a, w, i) => a + d1[i] * w, 0);
  const s2 = [3, 9, 7, 1, 3, 9, 7, 1, 3, 9, 7, 1, 3].reduce((a, w, i) => a + d2[i] * w, 0);
  return bloque1 + ((10 - (s1 % 10)) % 10) + bloque2 + ((10 - (s2 % 10)) % 10);
}

// ── Parámetros por cliente ───────────────────────────────────────────────────

{
  assert('parámetros: se guardan en controlConfigs con la clave m4p_parametros', PARAMETROS_CONFIG_ID === 'm4p_parametros');
  assert('parámetros: los 24 que usan los controles de la app (13 de siempre, el umbral de variación del neto del 01, con los 3 conceptos del total de aportes del 02 + sin_acreditacion del 20, el del 08, el del 12 los 6 de la planilla del 10 y el 12, y los conceptos que van y vienen del 24)', Object.keys(PARAM_DEFS).length === 24, Object.keys(PARAM_DEFS));
  const d = resolverParametros(null);
  assert('parámetros: sin nada guardado, todos en el valor de la norma y sin avisos',
    d.valores.tope_proporcional_ingreso_baja === false && d.valores.obra_social_en_dos_columnas === 'auto'
    && d.valores.neto_por_concepto === null && d.valores.columnas_negativas_por_diseno.length === 0 && d.avisos.length === 0, d);
  const cfg = {
    cliente: { tope_proporcional_ingreso_baja: true, acredita_por_cuil: 'si', inventado: true },
    empresas: { '02': { tope_proporcional_ingreso_baja: false } },
    _motivos: { tope_proporcional_ingreso_baja: 'lo proporciona el cliente' },
  };
  const c = resolverParametros(cfg);
  assert('parámetros: la capa del cliente pisa el valor por defecto', c.valores.tope_proporcional_ingreso_baja === true && c.origen.tope_proporcional_ingreso_baja === 'cliente');
  assert('parámetros: acepta los motivos con la forma del json del script (_motivos)', c.motivos.tope_proporcional_ingreso_baja === 'lo proporciona el cliente');
  assert('parámetros: un valor de tipo inválido se avisa y queda el de la norma', c.valores.acredita_por_cuil === false && c.avisos.some(a => a.includes('acredita_por_cuil')), c.avisos);
  assert('parámetros: uno que los controles no conocen se avisa', c.avisos.some(a => a.includes('inventado')), c.avisos);
  const e = resolverParametros(cfg, ['02']);
  assert('parámetros: la capa de la empresa pisa a la del cliente para esa empresa',
    e.valores.tope_proporcional_ingreso_baja === false && e.origen.tope_proporcional_ingreso_baja === 'empresa 02', e);
  const lista = [];
  assert('usarParametro: devuelve el valor efectivo', usarParametro(c, 'tope_proporcional_ingreso_baja', lista) === true);
  usarParametro(c, 'tope_proporcional_ingreso_baja', lista);
  usarParametro(c, 'acredita_por_cuil', lista);
  assert('usarParametro: anota sólo lo distinto de la norma, una vez, con su motivo',
    lista.length === 1 && lista[0].nombre === 'tope_proporcional_ingreso_baja' && lista[0].motivo === 'lo proporciona el cliente', lista);
  let tiro = false;
  try { usarParametro(c, 'tope_proporcional', []); } catch { tiro = true; }
  assert('usarParametro: un nombre mal escrito no pasa callado', tiro);
  assert('parametrosDistintos: lista los que marcan "específico del cliente"', parametrosDistintos(c).map(x => x.nombre).join() === 'tope_proporcional_ingreso_baja');
  assert('parametroValido: concepto es un número entero positivo o vacío', parametroValido('neto_por_concepto', 8450) && parametroValido('neto_por_concepto', null) && !parametroValido('neto_por_concepto', '8450'));
  assert('textoValor: se lee en criollo', textoValor(true) === 'sí' && textoValor('auto') === 'automático' && textoValor([]) === 'ninguna');
  const otro = resolverParametros({ empresas: { GS: { sin_acreditacion: true } } }, ['GS']);
  assert('parámetros: sin_acreditacion (la empresa no acredita por archivo; lo usa el 20) se conoce y no se avisa como desconocido',
    otro.avisos.length === 0 && otro.valores.sin_acreditacion === true, otro.avisos);
  // El seed del repo trae los parámetros de los clientes (sin legajos: las excepciones se cargan por pantalla).
  const { readFileSync } = await import('node:fs');
  const seed = JSON.parse(readFileSync('./hya-controles-config.seed.json', 'utf8'));
  const delSeed = seed.controlConfigs.filter(c => c.controlId === PARAMETROS_CONFIG_ID);
  const avisosSeed = delSeed.flatMap(c => [c.params, ...Object.keys(c.params.empresas || {}).map(e => [c.params, [e]])]
    .map(x => (Array.isArray(x) ? resolverParametros(x[0], x[1]) : resolverParametros(x)).avisos).flat());
  assert('seed: los parámetros precargados son válidos y de clientes del seed',
    delSeed.length === 8 && avisosSeed.length === 0 && delSeed.every(c => seed.clients.some(k => k.code === c.clientCode)), avisosSeed);
  assert('seed: no trae listas de legajos', delSeed.every(c => !JSON.stringify(c.params).includes('cuenta_sueldo_excepciones"')));
  assert('seed: GSMA, empresa GS, paga el neto por el 8450', resolverParametros(delSeed.find(c => c.clientCode === 'GSMA').params, ['GS']).valores.neto_por_concepto === 8450);
  const p = armarPaquete({ acumulado_largo: [] }, { parametros: cfg });
  assert('armarPaquete: deja los avisos de los parámetros a la vista de la pantalla', p.parametros.avisos.length === 2);
}

// ── 01 Variación de netos (v3) ───────────────────────────────────────────────

const NETOS_TABLAS = {
  conceptos: [
    { ID_CONCEPTO: '9000', NOMBRE_LARGO: 'LIQUIDO', N_ACUMULADO: 'IMP_NETO' },
    { ID_CONCEPTO: '8450', NOMBRE_LARGO: 'NETO A PAGAR', N_ACUMULADO: 'IMP_NETO2' },
    { ID_CONCEPTO: '1000', NOMBRE_LARGO: 'SUELDO BASICO', N_ACUMULADO: 'IMP_SUELDO' },
    { ID_CONCEPTO: '1500', NOMBRE_LARGO: 'PREMIO', N_ACUMULADO: 'IMP_PREMIO' },
    { ID_CONCEPTO: '1100', NOMBRE_LARGO: 'HORAS EXTRAS 50%', N_ACUMULADO: 'IMP_HE' },
  ],
  totales: [{ ID_TOTAL: '1', N_TOTAL: 'Haberes' }, { ID_TOTAL: '2', N_TOTAL: 'Descuentos' }],
  normas: ['1000', '1500', '1100'].map(id => ({ ID_CONCEPTO: id, SALIDA_TOTAL: '10', ID_TOTAL: '' })),
};
const MESES_01 = ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11'];
{
  const acum = [];
  const sueldo = (l, desde = MESES_01) => desde.forEach(m => acum.push(mes(l, m, 'IMP_SUELDO', 1000)));
  // 1: egreso del mes con la final más alta: queda fuera.
  sueldo('1'); acum.push(mes('1', '2026-10', 'IMP_NETO', 1000), mes('1', '2026-11', 'IMP_NETO', 3000));
  // 3: premio en julio, agosto, octubre y noviembre, no en septiembre: la ventana
  // del mes controlado (agosto a octubre) lo hace no habitual.
  sueldo('3');
  for (const m of ['2026-07', '2026-08', '2026-10', '2026-11']) acum.push(mes('3', m, 'IMP_PREMIO', 600));
  acum.push(mes('3', '2026-10', 'IMP_NETO', 1600), mes('3', '2026-11', 'IMP_NETO', 1600));
  // 4: el premio de septiembre se pagó en octubre imputado a septiembre: por mes
  // de imputación lo cobró los tres meses, es habitual.
  sueldo('4');
  for (const m of ['2026-08', '2026-10', '2026-11']) acum.push(mes('4', m, 'IMP_PREMIO', 600));
  acum.push(fila('4', '2026-10-28', '2026-09-01', 'IMP_PREMIO', 600));
  acum.push(mes('4', '2026-10', 'IMP_NETO', 2200), mes('4', '2026-11', 'IMP_NETO', 1600));
  // 5: en septiembre sólo un ajuste chico (30 de 600): no cuenta como cobro y se avisa.
  sueldo('5');
  for (const m of ['2026-08', '2026-10', '2026-11']) acum.push(mes('5', m, 'IMP_PREMIO', 600));
  acum.push(fila('5', '2026-10-28', '2026-09-01', 'IMP_PREMIO', 30));
  acum.push(mes('5', '2026-10', 'IMP_NETO', 1000), mes('5', '2026-11', 'IMP_NETO', 1600));
  // 6: en octubre cobró en la empresa B; en noviembre pasó a A.
  sueldo('6'); acum.push(mes('6', '2026-10', 'IMP_NETO', 1000), mes('6', '2026-11', 'IMP_NETO', 1050));
  // 7: horas extras habituales que suben: el neto varía, los haberes habituales (sin horas extras) no.
  sueldo('7');
  for (const m of ['2026-07', '2026-08', '2026-09', '2026-10']) acum.push(mes('7', m, 'IMP_HE', 100));
  acum.push(mes('7', '2026-11', 'IMP_HE', 500), mes('7', '2026-10', 'IMP_NETO', 1100), mes('7', '2026-11', 'IMP_NETO', 1500));
  const hist_empresas = [...hist(['1', '3', '4', '5', '7']),
    { ID_EMPLEADO: '6', FEC_INICIO: '2020-01-01 00:00:00', FEC_FIN: '2026-10-31 00:00:00', ID_EMPRESA: 'B' },
    { ID_EMPLEADO: '6', FEC_INICIO: '2026-11-01 00:00:00', FEC_FIN: '', ID_EMPRESA: 'A' }];
  const fases_alta = [{ ID_EMPLEADO: '1', FEC_ALTA_EMPLEADO: '2020-01-01 00:00:00', FEC_BAJA: '2026-11-15 00:00:00' },
    ...['3', '4', '5', '6', '7'].map(l => ({ ID_EMPLEADO: l, FEC_ALTA_EMPLEADO: '2020-01-01 00:00:00', FEC_BAJA: '' }))];
  const tablas = { ...NETOS_TABLAS, acumulado_largo: acum, hist_empresas, fases_alta };
  assert('netos v3: necesita el mes y los 3 anteriores (4 meses)', evaluarNecesidades('m4p_netos', { tablas }, armarPaquete(tablas, {}), '2026-11').motivos.length === 0);
  const r = correr(runM4pNetos, tablas, { empresas: ['A'] });
  const f = porLegajo(r);
  assert('netos v3: el egreso del mes queda fuera de la comparación y no cuenta', f['1']?.baja && !f['1'].alerta && r.conteos.evaluados === 5, r.conteos);
  assert('netos v3: la habitualidad se mira en los 3 meses antes del controlado', f['3'] && f['3'].cualesAct.includes('IMP_PREMIO'), f['3']);
  assert('netos v3: por mes de imputación, el pago atrasado cuenta como cobro de ese mes', f['4'] && !f['4'].cualesAct.includes('IMP_PREMIO'), f['4']);
  assert('netos v3: un ajuste chico no cuenta como cobro y se avisa en el hallazgo',
    f['5']?.alerta && f['5'].cualesAct.includes('IMP_PREMIO') && f['5'].obs.includes('ajuste chico'), f['5']);
  assert('netos v3: el neto del mes anterior cobrado en otra empresa de la base se suma (no sale "sin neto el mes anterior")',
    f['6'] && !f['6'].alerta && cerca(f['6'].otraEmpresa, 1000) && cerca(f['6'].varPct, 5), f['6']);
  assert('netos v3: los haberes habituales sin horas extras van como contexto, sin cambiar lo que se marca',
    f['7']?.alerta && cerca(f['7'].hhAct, 1000) && cerca(f['7'].hhAnt, 1000) && f['7'].varHhPct === 0 && f['7'].obs.includes('Haberes habituales'), f['7']);
  assert('netos v3: con la base entera lo dice en las notas', r.notas.some(n => n.includes('todas las empresas de la base')), r.notas);
  const filtrado = correr(runM4pNetos, tablas, { empresas: ['A'], empresaExtraccion: 'A' });
  assert('netos v3: si el portero filtró por empresa, lo avisa (el mes anterior sólo en esa empresa)', filtrado.notas.some(n => n.includes('filtrada por la empresa A')), filtrado.notas);
}
{
  // Parámetro neto_por_concepto: el neto va por el 8450, el 9000 viene en cero.
  const acum = [];
  for (const m of MESES_01) acum.push(mes('1', m, 'IMP_SUELDO', 1000), mes('2', m, 'IMP_SUELDO', 1000));
  acum.push(mes('1', '2026-10', 'IMP_NETO2', 1000), mes('1', '2026-11', 'IMP_NETO2', 2000));
  acum.push(mes('2', '2026-10', 'IMP_NETO2', 1000), mes('2', '2026-11', 'IMP_NETO2', 1000));
  acum.push(mes('1', '2026-11', 'IMP_NETO', 0), mes('2', '2026-10', 'IMP_NETO', 0));   // el 9000 existe y viene en cero
  const tablas = { ...NETOS_TABLAS, acumulado_largo: acum };
  const parametros = { cliente: { neto_por_concepto: 8450 }, motivos: { neto_por_concepto: 'el neto se paga por el concepto 8450' } };
  const sin = correr(runM4pNetos, tablas);
  assert('neto_por_concepto: sin el parámetro el 9000 está en cero y se informa', !!sin.sinDato, sin);
  const r = correr(runM4pNetos, tablas, { parametros });
  const f = porLegajo(r);
  assert('neto_por_concepto: con el parámetro mide el 8450', f['1']?.alerta && cerca(f['1'].varPct, 100) && f['2'] && !f['2'].alerta, r.filas);
  assert('neto_por_concepto: el resultado lo marca como específico del cliente, con el motivo',
    r.parametrosCliente.length === 1 && r.parametrosCliente[0].motivo.includes('8450'), r.parametrosCliente);
  const s = summarizeM4pNetos(r);
  assert('neto_por_concepto: el resumen lo muestra', s.insights.some(i => i.label.startsWith('Específico del cliente: neto_por_concepto = 8450')), s.insights);
  const r17 = correr(runM4pNetosImposibles, { ...tablas, acumulado_largo: [...acum, mes('3', '2026-11', 'IMP_NETO2', -10), mes('3', '2026-11', 'IMP_SUELDO', 100)],
    normas: [...tablas.normas, { ID_CONCEPTO: '8900', SALIDA_TOTAL: '', ID_TOTAL: '1' }],
    conceptos: [...tablas.conceptos, { ID_CONCEPTO: '8900', NOMBRE_LARGO: 'TOTAL HABERES', N_ACUMULADO: 'IMP_SUELDO' }] }, { parametros });
  assert('neto_por_concepto: 17 también mide el neto del parámetro', r17.filas.some(x => x.legajo === '3' && x.especifico && x.obs.includes('específico')), r17.filas);
}

// ── 02 Aportes con tope (nuevo) ──────────────────────────────────────────────

const AP_TABLAS = {
  conceptos: [
    { ID_CONCEPTO: '6005', NOMBRE_LARGO: 'JUBILACION', N_ACUMULADO: 'AP_JUB' },
    { ID_CONCEPTO: '6018', NOMBRE_LARGO: 'LEY 19032', N_ACUMULADO: 'AP_LEY' },
    { ID_CONCEPTO: '6041', NOMBRE_LARGO: 'OBRA SOCIAL', N_ACUMULADO: 'AP_OS' },
    { ID_CONCEPTO: '6042', NOMBRE_LARGO: 'APORTE ANSSAL', N_ACUMULADO: 'AP_ANS' },
    { ID_CONCEPTO: '8000', NOMBRE_LARGO: 'TOTAL HABERES CON APORTE', N_ACUMULADO: 'TOT_CAP' },
    { ID_CONCEPTO: '8100', NOMBRE_LARGO: 'TOTAL NO REM CON APORTES', N_ACUMULADO: 'TOT_NRCA' },
    { ID_CONCEPTO: '5820', NOMBRE_LARGO: 'SAC IMPONIBLE', N_ACUMULADO: 'SAC_IMPO' },
    { ID_CONCEPTO: '3624', NOMBRE_LARGO: 'DIAS SAC SEGUNDO SEMESTRE', N_ACUMULADO: 'DIAS_SAC2' },
  ],
  totales: [{ ID_TOTAL: '4', N_TOTAL: 'Haberes con aporte' }, { ID_TOTAL: '5', N_TOTAL: 'No Remun. con Aportes' }],
  normas: [{ ID_CONCEPTO: '8000', SALIDA_TOTAL: '', ID_TOTAL: '4' }, { ID_CONCEPTO: '8100', SALIDA_TOTAL: '', ID_TOTAL: '5' }],
  val_sociedad: [
    { ID_SOCIEDAD: 'S1', ID_CONCEPTO: '606', NOMBRE_LARGO: 'TOPE APORTES', FEC_INICIO: '2025-09-01 00:00:00', FEC_FIN: '2026-08-31 00:00:00', VALOR: '1500' },
    { ID_SOCIEDAD: 'S1', ID_CONCEPTO: '606', NOMBRE_LARGO: 'TOPE APORTES', FEC_INICIO: '2026-09-01 00:00:00', FEC_FIN: '', VALOR: '2000' },
  ],
};
const ap = (l, col, v) => mes(l, '2026-11', col, v, { sociedad: 'S1' });
const aportes = (l, rem, jub, ley, os) => [ap(l, 'TOT_CAP', rem), ap(l, 'AP_JUB', jub), ap(l, 'AP_LEY', ley), ap(l, 'AP_OS', os)];
const faseAlta = (l, alta = '2020-01-01', baja = '') => ({ ID_EMPLEADO: l, FEC_ALTA_EMPLEADO: `${alta} 00:00:00`, FEC_BAJA: baja ? `${baja} 00:00:00` : '' });
{
  const acum = [
    ...aportes('1', 1000, 110, 30, 30),               // bien
    ...aportes('2', 3000, 330, 90, 90),               // aportó sobre todo: el tope es 2000
    ...aportes('3', 1000, 110.5, 30, 30),             // 50 centavos de más: dentro del peso
    ...aportes('4', 1000, 0, 0, 0),                   // pasante
    ...aportes('5', 1000, 110, 0, 0),                 // jubilado que trabaja
    ...aportes('6', 1000, 100, 30, 30),               // baja del mes
    ...aportes('7', 3000, 110, 30, 30),               // alta el 16: tope proporcional si el cliente lo pide
    ...aportes('8', 1000, 220, 60, 60), ap('8', 'SAC_IMPO', 3000), ap('8', 'DIAS_SAC2', 180),   // SAC topeado por días
    ...aportes('9', 1000, 110, 30, 45), ap('9', 'TOT_NRCA', 500),                                // no remunerativo con obra social
  ];
  const fases_alta = [faseAlta('1'), faseAlta('2'), faseAlta('3'), faseAlta('4'), faseAlta('5'), faseAlta('6', '2020-01-01', '2026-11-15'),
    faseAlta('7', '2026-11-16'), faseAlta('8'), faseAlta('9')];
  const tp = (l, mod, cond = '') => ({ ID_EMPLEADO: l, FEC_INICIO: '2020-01-01 00:00:00', FEC_FIN: '', ID_MOD_CONTRAT: mod, ID_COD_CONDICI: cond });
  const hist_tp_empl = [tp('4', '27'), tp('5', '8', '2')];
  const mod_contrat = [{ ID_MOD_CONTRAT: '27', N_MOD_CONTRAT: 'Pasantías' }, { ID_MOD_CONTRAT: '8', N_MOD_CONTRAT: 'Tiempo indeterminado' }];
  const cod_condici = [{ ID_COD_CONDICI: '2', N_COD_CONDICI: 'Jubilado' }];
  const tablas = { ...AP_TABLAS, acumulado_largo: acum, fases_alta, hist_tp_empl, mod_contrat, cod_condici };
  const r = correr(runM4pAportes, tablas);
  const f = porLegajo(r);
  assert('aportes: lo correcto no se marca', f['1'] && !f['1'].alerta && cerca(f['1'].esp.jub, 110), f['1']);
  assert('aportes: tope de la sociedad vigente a la fecha de pago (concepto 606)', f['2']?.alerta && f['2'].tope === 2000 && cerca(f['2'].esp.jub, 220) && f['2'].sugerencia === 'real', f['2']);
  assert('aportes: tolerancia de 1 peso', f['3'] && !f['3'].alerta, f['3']);
  assert('aportes: el pasante se compara contra su norma (sin aportes)', f['4'] && !f['4'].alerta && f['4'].regimen === 'pasantia', f['4']);
  assert('aportes: el jubilado aporta sólo jubilación (condición SICOSS)', f['5'] && !f['5'].alerta && f['5'].regimen === 'jubilado', f['5']);
  assert('aportes: la baja del mes queda a revisar a mano, sin sugerencia', f['6']?.alerta && f['6'].sugerencia === null && f['6'].obs.includes('Baja'), f['6']);
  assert('aportes: sin el parámetro, el tope no se proporciona en el mes de ingreso', f['7']?.alerta && cerca(f['7'].esp.jub, 220), f['7']);
  assert('aportes: el SAC se topea con tope × días del semestre / 360', f['8'] && !f['8'].alerta && cerca(f['8'].baseSac, 1000), f['8']);
  assert('aportes: la obra social suma lo no remunerativo con aporte de obra social', f['9'] && !f['9'].alerta && cerca(f['9'].esp.os, 45), f['9']);
  const sinAportes = porLegajo(correr(runM4pAportes, { ...tablas, hist_tp_empl: [] }))['4'];
  assert('aportes: con remuneración y sin ningún aporte dice qué hacer hoy, y no manda a un parámetro que no existe',
    sinAportes?.alerta && /ningún aporte liquidado/.test(sinAportes.obs) && /condición SICOSS/.test(sinAportes.obs) && /modo revisión/.test(sinAportes.obs) && !/parámetro/.test(sinAportes.obs), sinAportes);
  assert('aportes: cuenta en legajos', r.conteos.evaluados === 9 && r.conteos.alertas === 3, r.conteos);
  const s = summarizeM4pAportes(r);
  assert('aportes: el resumen cuenta en legajos', s.unit === 'legajo' && s.unitsTotal === 9 && s.unitsWithDiff === 3, s);
  assert('aportes: dice que el paquete no trae las fórmulas vigentes', r.notas.some(n => n.includes('formulas_vigentes')), r.notas);

  // Totales mes + SAC con otro número (AYSA los graba en 6015, 6017 y 6040): el parámetro por cliente los reemplaza.
  const otrosNum = { ...tablas, conceptos: tablas.conceptos.map(c => ({ '6005': '6015', '6018': '6017', '6041': '6040' }[c.ID_CONCEPTO] ? { ...c, ID_CONCEPTO: { '6005': '6015', '6018': '6017', '6041': '6040' }[c.ID_CONCEPTO] } : c)) };
  const sinParam = correr(runM4pAportes, otrosNum);
  assert('aportes: con otros números de total y sin parámetro, no corre y dice qué concepto falta', !sinParam.filas?.length && JSON.stringify(sinParam).includes('6005'), sinParam);
  const conParam = correr(runM4pAportes, otrosNum, { parametros: { cliente: { concepto_total_jub: [6015], concepto_total_ley: [6017], concepto_total_os: [6040] }, motivos: {} } });
  assert('aportes: con concepto_total_* da lo mismo que con los números de siempre', conParam.conteos.evaluados === 9 && conParam.conteos.alertas === 3 && cerca(porLegajo(conParam)['2'].esp.jub, 220), conParam.conteos);
  const prm = { cliente: { concepto_total_jub: [6015], concepto_total_ley: [6017], concepto_total_os: [6040] }, motivos: {} };
  // D-193. Sin el total, y con el mes y el SAC guardados aparte, se suman las partes; el 6015 no se toca.
  const parte = { AP_JUB: ['6000', '6002'], AP_LEY: ['6010', '6012'], AP_OS: ['6030', '6034'] };
  const enPartes = { ...otrosNum, conceptos: [...otrosNum.conceptos, ...Object.entries(parte).flatMap(([c, ids]) => ids.map((id, k) => ({ ID_CONCEPTO: id, NOMBRE_LARGO: `${c} ${k ? 'S/SAC' : 'MES'}`, N_ACUMULADO: `${c}_${k}` })))],
    acumulado_largo: otrosNum.acumulado_largo.flatMap(f => (parte[f.columna] ? [0.75, 0.25].map((q, k) => ({ ...f, columna: `${f.columna}_${k}`, valor: String(Number(f.valor) * q) })) : [f])) };
  const porPartes = correr(runM4pAportes, enPartes);
  assert('D-193: sin el total del aporte se suman el del mes y el del SAC, da lo mismo y se dice', porPartes.conteos?.evaluados === 9 && porPartes.conteos.alertas === 3 && /se suman sus partes: Jubilación total \(mes \+ SAC\), 6000 \+ 6002;/.test(porPartes.notas.join()), porPartes);
  // El total de no remunerativos que va sólo a la obra social se llama distinto en cada base.
  const conTotal5 = (N_TOTAL) => porLegajo(correr(runM4pAportes, { ...tablas, totales: tablas.totales.map(t => (t.ID_TOTAL === '5' ? { ...t, N_TOTAL } : t)) }))['9'];
  assert('D-193: "Tot Ctos NR -solo- base O.S." entra en la base de obra social', cerca(conTotal5('Tot Ctos NR -solo-  base O.S.')?.esp.os, 45), conTotal5('Tot Ctos NR -solo-  base O.S.'));
  assert('D-193: uno que dice "sin base O.S." no', cerca(conTotal5('Tot Ctos NR sin base O.S.')?.esp.os, 30), conTotal5('Tot Ctos NR sin base O.S.'));
  const faltaSac = correr(runM4pAportes, { ...enPartes, conceptos: enPartes.conceptos.filter(c => c.ID_CONCEPTO !== '6002') });
  assert('D-193: si falta el del SAC no se suma a medias: no corre', !faltaSac.filas?.length && JSON.stringify(faltaSac).includes('6005'), faltaSac);
  const evSin = evaluarNecesidades('m4p_aportes', { tablas: otrosNum }, armarPaquete(otrosNum, {}), '2026-11');
  const evParam = evaluarNecesidades('m4p_aportes', { tablas: otrosNum }, armarPaquete(otrosNum, { parametros: prm }), '2026-11');
  assert('aportes: la evaluación de necesidades también usa el parámetro', JSON.stringify(evSin.motivos).includes('6005') && !JSON.stringify(evParam.motivos).includes('6005'), [evSin.motivos, evParam.motivos]);

  // AYSA no graba el aporte del SAC en el total del mes: el parámetro es una lista que se suma (Guille, 09/12).
  const partido = { ...otrosNum,
    conceptos: [...otrosNum.conceptos, { ID_CONCEPTO: '6002', NOMBRE_LARGO: 'JUBILACION SAC', N_ACUMULADO: 'AP_JUB2' }],
    acumulado_largo: otrosNum.acumulado_largo.map(f => (f.legajo === '1' && f.columna === 'AP_JUB' ? { ...f, valor: '100' } : f))
      .concat([ap('1', 'AP_JUB2', 10)]) };
  const prmUno = { cliente: { concepto_total_jub: [6015], concepto_total_ley: [6017], concepto_total_os: [6040] }, motivos: {} };
  const prmSuma = { cliente: { concepto_total_jub: [6015, 6002], concepto_total_ley: [6017], concepto_total_os: [6040] }, motivos: {} };
  const soloMes = porLegajo(correr(runM4pAportes, partido, { parametros: prmUno }));
  const sumado = porLegajo(correr(runM4pAportes, partido, { parametros: prmSuma }));
  assert('aportes: con un solo concepto, el aporte que está en otro concepto falta', soloMes['1']?.alerta && cerca(soloMes['1'].real.jub, 100), soloMes['1']);
  assert('aportes: con la lista, los conceptos se suman', sumado['1'] && !sumado['1'].alerta && cerca(sumado['1'].real.jub, 110), sumado['1']);
  const declarados = correr(runM4pAportes, partido, { parametros: prmSuma }).parametrosCliente;
  assert('aportes: los conceptos del total que cargó el cliente salen declarados en el resultado, con su valor',
    ['jub', 'ley', 'os'].every(k => declarados.some(x => x.nombre === `concepto_total_${k}` && x.origen === 'cliente'))
    && declarados.find(x => x.nombre === 'concepto_total_jub').valor.join() === '6015,6002', declarados);
  assert('aportes: sin esos parámetros, el resultado no declara ninguno', !correr(runM4pAportes, tablas).parametrosCliente.some(x => x.nombre.startsWith('concepto_total_')));
  const faltaUno = correr(runM4pAportes, otrosNum, { parametros: prmSuma });
  assert('aportes: si un concepto de la lista no está, no corre y lo nombra', !faltaUno.filas?.length && JSON.stringify(faltaUno).includes('6002'), faltaUno);
  assert('parámetro concepto_total_jub: acepta una lista de conceptos', parametroValido('concepto_total_jub', [6015, 6002]) && !parametroValido('concepto_total_jub', 6015));

  const prop = correr(runM4pAportes, tablas, { parametros: { cliente: { tope_proporcional_ingreso_baja: true }, motivos: { tope_proporcional_ingreso_baja: 'el cliente lo proporciona' } } });
  const f7 = prop.filas.find(x => x.legajo === '7');
  assert('tope_proporcional_ingreso_baja: con el parámetro, el tope va a 15 de 30 días y no se marca',
    f7 && !f7.alerta && cerca(f7.topeEf, 1000) && f7.especifico, f7);
  assert('tope_proporcional_ingreso_baja: sale como específico del cliente', prop.parametrosCliente.some(x => x.nombre === 'tope_proporcional_ingreso_baja'), prop.parametrosCliente);

  const sinCond = correr(runM4pAportes, { ...tablas, cod_condici: undefined });
  assert('aportes: sin cod_condici no reconoce al jubilado y lo dice', sinCond.filas.find(x => x.legajo === '5')?.alerta && sinCond.notas.some(n => n.includes('cod_condici')), sinCond.notas);

  const topeMenor = correr(runM4pAportes, { ...tablas, val_sociedad: tablas.val_sociedad.map(v => (v.VALOR === '2000' ? { ...v, VALOR: '1000' } : v)) });
  assert('aportes: tope cargado menor que el de un año antes: no corre y pide revisarlo', topeMenor.error?.includes('REVISAR TOPE CARGADO'), topeMenor.error);
  const sinTope = correr(runM4pAportes, { ...tablas, val_sociedad: [] });
  assert('aportes: sin tope cargado no corre (no completa con cero)', sinTope.error?.includes('tope de aportes'), sinTope.error);
  const sinSociedad = { ...tablas, acumulado_largo: acum.map(({ sociedad, ...x }) => x) };
  const eSoc = evaluarNecesidades('m4p_aportes', { tablas: sinSociedad }, armarPaquete(sinSociedad, {}), '2026-11');
  assert('aportes: sin la sociedad en el acumulado, falta y lo dice', eSoc.motivos.some(m => m.includes('sociedad')));
  assert('aportes: sin la sociedad en el acumulado, no puede y hay que pedir el paquete de nuevo', eSoc.estado === 'no_puede' && eSoc.pedirDeNuevo === true, eSoc);

  // Lo que la pantalla avisa antes de correr es lo mismo que el control dice al correr.
  const nec = (t) => evaluarNecesidades('m4p_aportes', { tablas: t }, armarPaquete(t, {}), '2026-11');
  const eTodo = nec(tablas);
  assert('aportes: con SAC imponible y sin fórmulas vigentes, la pantalla avisa lo mismo que la nota',
    eTodo.estado === 'listo_con_menos' && eTodo.sinMirar.length === 1 && eTodo.sinMirar[0].includes('SAC sobre acuerdos'), eTodo);
  const sinSacImpo = { ...tablas, conceptos: tablas.conceptos.filter(c => c.ID_CONCEPTO !== '5820') };
  const eSinSac = nec(sinSacImpo);
  const rSinSac = correr(runM4pAportes, sinSacImpo);
  assert('aportes: sin SAC imponible, las fórmulas no hacen falta (ni la pantalla ni la nota lo avisan)',
    !eSinSac.sinMirar.some(t => t.includes('SAC sobre acuerdos')) && !rSinSac.notas.some(n => n.includes('formulas_vigentes')), { e: eSinSac, n: rSinSac.notas });
  const conFormulas = { ...tablas, formulas_vigentes: [{ ID_CONCEPTO: '9999', LONG_INFO: 'x' }] };
  assert('aportes: con todo, listo', nec(conFormulas).estado === 'listo', nec(conFormulas));
  const sinTp = { ...conFormulas, hist_tp_empl: undefined };
  const eSinTp = nec(sinTp);
  const rSinTp = correr(runM4pAportes, sinTp);
  assert('aportes: sin hist_tp_empl no reconoce pasantías ni jubilados, y la pantalla y la nota dicen lo mismo',
    eSinTp.sinMirar.length === 1 && eSinTp.sinMirar[0].includes('pasantías ni los jubilados')
      && rSinTp.notas.some(n => n.includes('no se reconocen las pasantías ni los jubilados'))
      && rSinTp.filas.find(x => x.legajo === '5')?.alerta && rSinTp.filas.find(x => x.legajo === '4')?.alerta, { e: eSinTp, n: rSinTp.notas });
  const sinMod = { ...conFormulas, mod_contrat: undefined };
  const eSinMod = nec(sinMod);
  const rSinMod = correr(runM4pAportes, sinMod);
  assert('aportes: sin mod_contrat la modalidad 27 igual es pasantía; la pantalla y la nota lo dicen así',
    eSinMod.sinMirar.join().includes('sólo por la modalidad 27') && rSinMod.filas.find(x => x.legajo === '4')?.regimen === 'pasantia'
      && rSinMod.notas.some(n => n.includes('sólo por la modalidad 27')), { e: eSinMod, n: rSinMod.notas });
  assert('aportes: sin cod_condici la pantalla avisa lo de los jubilados', nec({ ...conFormulas, cod_condici: undefined }).sinMirar.join().includes('jubilados'));
}

// Los totales con aporte que la base guarda aparte del total 4 (Toyota: 5895, los plus, y 5900, las actas de ajuste).
{
  const c = (id, n, col) => ({ ID_CONCEPTO: id, NOMBRE_LARGO: n, N_ACUMULADO: col });
  const suma = (t) => '0'.repeat(t - 1) + '1';
  const IMPONIBLE = "aux = #3633\n' real = #5800 + #4500\nreal = #5800+#5895 - leeacumnum(5800) - leeacumnum(5895)  ' antes sumaba #4500\nacaba(real)";
  const CON_APORTE = "valor=@5800+@3613 +@5895 ' + #4500\nacaba(valor)";
  const base = (acum, { imponible = IMPONIBLE, conAporte = CON_APORTE, plus = 'PLUS POR TURNO' } = {}) => ({ ...AP_TABLAS,
    conceptos: [...AP_TABLAS.conceptos.filter(x => !['8000', '5820'].includes(x.ID_CONCEPTO)), c('5800', 'TOT DEVENGOS COTIZABLES', 'TOT_CAP'), c('5810', 'REMUNERACION IMPONIBLE', 'REM_IMPO'),
      c('5840', 'TOTAL DE HABERES CON APORTE DEL ME', 'TOT_5840'), c('5820', 'SAC IMPONIBLE', 'SAC_IMPO'), c('3613', 'SAC 1', 'SAC1'), c('5895', 'TOT CTOS PLUS', 'TOT_PLUS'), c('1741', plus, 'PLUS'), c('4500', 'TOTAL DECRETOS', 'TOT_DEC')],
    totales: [...AP_TABLAS.totales, { ID_TOTAL: '84', N_TOTAL: 'Tot. Adic. Plus' }, { ID_TOTAL: '70', N_TOTAL: 'Total Decretos' }],
    normas: [{ ID_CONCEPTO: '5800', SALIDA_TOTAL: '', ID_TOTAL: '4' }, { ID_CONCEPTO: '5895', SALIDA_TOTAL: '', ID_TOTAL: '84' }, { ID_CONCEPTO: '4500', SALIDA_TOTAL: '', ID_TOTAL: '70' }, { ID_CONCEPTO: '1741', SALIDA_TOTAL: suma(84), ID_TOTAL: '' }],
    formulas_vigentes: [{ ID_CONCEPTO: '5810', LONG_INFO: imponible }, { ID_CONCEPTO: '5840', LONG_INFO: conAporte }],
    acumulado_largo: acum, fases_alta: [...new Set(acum.map(x => x.legajo))].map(l => faseAlta(l)) });
  // Un recibo: `toma` es la base sobre la que Meta4 aportó.
  const recibo = (l, sueldo, plus, toma) => [...aportes(l, sueldo, toma * 0.11, toma * 0.03, toma * 0.03), ap(l, 'REM_IMPO', toma), ap(l, 'TOT_5840', sueldo + plus), ap(l, 'TOT_PLUS', plus), ap(l, 'PLUS', plus)];
  const bien = [...recibo('1', 1000, 200, 1200), ...recibo('2', 1100, 300, 1400), ...recibo('3', 1900, 400, 2000), ...recibo('4', 3000, 500, 2000), ...recibo('5', 1000, 0, 1000), ap('5', 'SAC_IMPO', 0)];
  const r = correr(runM4pAportes, base(bien));
  assert('total con aporte aparte: lo suman las dos fórmulas y lo prueban los legajos: entra en la remuneración y no se marca',
    r.conteos.alertas === 0 && porLegajo(r)['1'].rem === 1200 && cerca(porLegajo(r)['3'].esp.jub, 220) && r.notas.some(n => /suma también "TOT CTOS PLUS"/.test(n) && /con él 3 legajos y sin él 0/.test(n)), r);
  const falta = correr(runM4pAportes, base([...bien, ...recibo('6', 1000, 200, 1000)]));
  assert('total con aporte aparte: al legajo que no aportó sobre el plus se lo marca (antes no se veía)', falta.conteos.alertas === 1 && cerca(porLegajo(falta)['6'].dif.jub, -22), porLegajo(falta)['6']);
  const contra = correr(runM4pAportes, base([...recibo('1', 1000, 200, 1000), ...recibo('2', 1100, 300, 1100), ...recibo('3', 1000, 200, 1200)]));
  assert('total con aporte aparte: si la mayoría no aporta sobre él no se suma, y se dice', porLegajo(contra)['1'].rem === 1000 && contra.conteos.alertas === 1 && porLegajo(contra)['3'].alerta
    && contra.notas.some(n => /No se sumó a la remuneración "TOT CTOS PLUS"/.test(n)), contra);
  for (const [que, op] of [['sólo lo suma la imponible (lo no remunerativo de obra social)', { conAporte: "valor=@5800+@3613 '+@5895\nacaba(valor)" }], ['en la imponible está comentado', { imponible: "'real = #5800+#5895\nreal = #5800" }]]) {
    const x = correr(runM4pAportes, base(bien, op));
    assert(`total con aporte aparte: si ${que}, no se suma y se sigue marcando`, porLegajo(x)['1'].rem === 1000 && porLegajo(x)['1'].alerta && porLegajo(x)['2'].alerta && x.conteos.alertas === 3, x);
  }
  const noCierra = correr(runM4pAportes, base(bien.map(f => (f.columna === 'TOT_5840' ? { ...f, valor: String(Number(f.valor) + 50) } : f))));
  assert('total con aporte aparte: si el total de haberes con aporte no da lo que dice su fórmula, no hay prueba', porLegajo(noCierra)['1'].alerta && noCierra.notas.some(n => n.includes('ningún legajo que lo pruebe')), noCierra.notas);
  const bis = correr(runM4pAportes, base(bien, { plus: 'SUSPENSION ART 223 BIS' }));
  assert('total con aporte aparte: el art. 223 bis que viene adentro no se suma, y el aporte sobre él se marca', porLegajo(bis)['1'].rem === 1000 && porLegajo(bis)['1'].alerta && bis.notas.some(n => /\(PLUS\): esa parte no se sumó/.test(n)), bis.notas);
  const sinF = correr(runM4pAportes, { ...base(bien), formulas_vigentes: undefined });
  assert('total con aporte aparte: sin las fórmulas no se suma y se dice', porLegajo(sinF)['1'].alerta && sinF.notas.some(n => n.includes('no se ve si la remuneración suma otros totales con aporte')), sinF.notas);

  // El tope que Meta4 bajó por días: se dice, y sigue marcado.
  const bajo = correr(runM4pAportes, base([...bien, ...recibo('7', 3000, 0, 1600), ...recibo('8', 3000, 0, 1590)]));
  const t = porLegajo(bajo);
  assert('tope bajado por días: si los tres aportes cierran con 24 de 30 días lo dice y sigue marcado', t['7']?.alerta && cerca(t['7'].esp.jub, 220) && /Meta4 bajó el tope a 24 de 30 días/.test(t['7'].obs), t['7']);
  assert('tope bajado por días: si no cierra con días enteros no lo dice', t['8']?.alerta && !/bajó el tope/.test(t['8'].obs), t['8']);
}
{
  // ANSSAL: la obra social viene en dos columnas (2,55 % + 0,45 %).
  const acum = ['1', '2'].flatMap(l => [...aportes(l, 1000, 110, 30, 25.5), ap(l, 'AP_ANS', 4.5)]);
  const tablas = { ...AP_TABLAS, acumulado_largo: acum, fases_alta: [faseAlta('1'), faseAlta('2')] };
  const auto = correr(runM4pAportes, tablas);
  assert('obra_social_en_dos_columnas automático: detecta el ANSSAL aparte y lo suma', auto.filas.every(x => !x.alerta) && auto.notas.some(n => n.includes('detectado solo')), auto.notas);
  assert('obra_social_en_dos_columnas automático: es el valor por defecto, no se marca como específico', auto.parametrosCliente.length === 0);
  const no = correr(runM4pAportes, tablas, { parametros: { cliente: { obra_social_en_dos_columnas: false } } });
  assert('obra_social_en_dos_columnas en "no": no suma el ANSSAL y la obra social queda corta',
    no.filas.every(x => x.alerta && cerca(x.dif.os, -4.5)) && no.parametrosCliente.some(x => x.nombre === 'obra_social_en_dos_columnas'), no.filas.map(x => x.dif));
}

// ── 04 Sobregiros (v3) ───────────────────────────────────────────────────────

{
  const conceptos = [
    { ID_CONCEPTO: '8508', NOMBRE_LARGO: 'AJUSTE NEGATIVO', N_ACUMULADO: 'SOBREG' },
    { ID_CONCEPTO: '8505', NOMBRE_LARGO: 'RECUPERO AJUSTE NEGATIVO', N_ACUMULADO: 'RECUP' },
    { ID_CONCEPTO: '9000', NOMBRE_LARGO: 'NETO', N_ACUMULADO: 'IMP_NETO' },
  ];
  // 14 meses en el paquete, de 2025-10 a 2026-11; la ventana es de 12 (2025-12 a 2026-11).
  const meses = Array.from({ length: 14 }, (_, k) => {
    const d = new Date(Date.UTC(2026, 10 - k, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  });
  const acum = meses.map(m => mes('9', m, 'IMP_NETO', 1000));
  acum.push(mes('1', '2026-03', 'SOBREG', 100), mes('1', '2026-05', 'RECUP', 100));   // recuperos guardados en positivo en esta base
  acum.push(mes('2', '2025-11', 'SOBREG', 200), mes('2', '2026-02', 'RECUP', 200));   // sobregiro de antes de la ventana, recuperado en 3 meses
  acum.push(mes('3', '2025-10', 'SOBREG', 300), mes('3', '2026-11', 'RECUP', 300));   // recuperado en 13 meses
  acum.push(mes('4', '2026-11', 'SOBREG', 50));                                        // sobregiro del mes
  acum.push(mes('5', '2026-04', 'SOBREG', -80));                                       // sobregiro guardado en negativo
  const r = correr(runM4pSobregiros, { acumulado_largo: acum, conceptos });
  const f = porLegajo(r);
  assert('sobregiros v3: el signo del recupero sale de la base (positivo acá): recuperado entero no se marca', !f['1'] && r.notas.some(n => n.includes('signo positivo')), r.notas);
  assert('sobregiros v3: recuperado de más lo cierra un sobregiro anterior recuperado en 12 meses o menos: explicado, no sale', !f['2'], f['2']);
  assert('sobregiros v3: si ese recupero tardó más de 12 meses, sale', f['3'] && f['3'].obs.includes('13 meses'), f['3']);
  assert('sobregiros v3: el sobregiro del mes todavía sin recuperar sale como probablemente explicado', f['4']?.sugerencia === 'explicado', f['4']);
  assert('sobregiros v3: un sobregiro guardado en negativo se sigue marcando y dice de qué mes es', f['5']?.saldo === -80 && f['5'].obs.includes('2026-04 está guardado en negativo') && !f['3'].obs.includes('en negativo'), f['5']);
  assert('sobregiros v3: plan de recupero pactado como [FALTA]', r.notas.some(n => n.includes('[FALTA:')));
}

// ── 05 Vacaciones (v3): sólo en los tipos de pago donde se descuentan días ───

{
  const conceptos = [{ ID_CONCEPTO: '3550', NOMBRE_LARGO: 'DIAS VACACIONES', N_ACUMULADO: 'CANT_VACP' },
    { ID_CONCEPTO: '450', NOMBRE_LARGO: 'DTO VACACIONES', N_ACUMULADO: 'CANT_VACD' }];
  const v = (l, col, n, tp) => mes(l, '2026-11', col, n, { tp_pago: tp });
  const acum = [
    mes('9', '2026-10', 'CANT_VACP', 0, { tp_pago: '1' }),
    v('1', 'CANT_VACP', 14, '1'), v('1', 'CANT_VACD', -14, '1'),
    v('2', 'CANT_VACP', 10, '3'),                                   // jornalizado: el 450 no vive en ese tipo de pago
    v('3', 'CANT_VACP', 10, '1'), v('3', 'CANT_VACD', -7, '1'),
    v('4', 'CANT_VACP', 5, '1'), v('4', 'CANT_VACD', -5, '1'), v('4', 'CANT_VACP', 8, '3'),
  ];
  const r = correr(runM4pVacaciones, { acumulado_largo: acum, conceptos });
  const f = porLegajo(r);
  assert('vacaciones v3: pagas sólo en un tipo de pago sin descuento: no comparable', f['2']?.noComparable && !f['2'].alerta, f['2']);
  assert('vacaciones v3: diferencia en el tipo de pago que descuenta se marca', f['3']?.alerta && cerca(f['3'].saldo, 3), f['3']);
  assert('vacaciones v3: lo pagado en otro tipo de pago no se compara', f['4'] && !f['4'].alerta && cerca(f['4'].fuera, 8), f['4']);
  assert('vacaciones v3: los no comparables no cuentan para el semáforo', r.conteos.evaluados === 3 && r.conteos.alertas === 1, r.conteos);
}

// ── 06 Datos bancarios (v3) y sus parámetros ─────────────────────────────────

{
  const conceptos = [{ ID_CONCEPTO: '9000', NOMBRE_LARGO: 'LIQUIDO', N_ACUMULADO: 'IMP_NETO' }];
  const formas_pago = [{ ID_FORMA_PAGO: '1', N_FORMA_PAGO: 'Transferencia bancaria' }];
  const CBU7 = armarCbu('0070003', '0000000000001');
  const CBU7b = armarCbu('0070003', '0000000000002');
  const enCuenta = (cbu) => `0${cbu.slice(0, 8)}000${cbu.slice(8)}`;   // formato del cliente: 26 caracteres
  const dp = (l, banco, cbu, nc = '', act = '2020-01-01 00:00:00') => ({ ID_EMPLEADO: l, ID_DATO_PAGO: '1', FEC_INICIO: '2020-01-01 00:00:00', FEC_FIN: '',
    ID_BANCO: banco, ID_FORMA_PAGO: '1', CBU: cbu, NUM_CUENTA: nc, FEC_ULT_ACTUALIZAC: act });
  const datos_pago = [
    dp('1', '7', '0'.repeat(22)),                       // CBU de ceros: vacío
    dp('2', '7', '', CBU7, '2026-11-10 09:00:00'),      // CBU válido en el número de cuenta; cambiado en el mes
    dp('3', '7', '', enCuenta(CBU7b)),                  // CBU dentro del número de cuenta (formato del cliente)
    dp('4', '7', ''),                                   // sin CBU ni cuenta
    dp('5', '7', '', '12345'),                          // cuenta sueldo por número
    dp('6', '11', CBU7),                                // banco del maestro distinto de la entidad del CBU
    dp('7', '', CBU7),                                  // con CBU y sin banco en el maestro
    dp('8', '7', CBU7, '', '2026-11-06 10:00:00'),      // ingresó en el mes: la primera carga no es un cambio
  ];
  const legs = ['1', '2', '3', '4', '5', '6', '7', '8'];
  const acum = legs.map(l => mes(l, '2026-11', 'IMP_NETO', 1000));
  const fases_alta = legs.map(l => faseAlta(l, l === '8' ? '2026-11-05' : '2020-01-01'));
  const tablas = { acumulado_largo: acum, conceptos, formas_pago, datos_pago, fases_alta };
  const r = correr(runM4pBancarios, tablas);
  const de = (res, l) => res.filas.filter(x => x.legajo === l);
  const alerta = (res, l) => de(res, l).some(x => x.alerta && !x.cambio && !x.repetido);      // el CBU de prueba se repite a propósito
  assert('bancarios v3: un CBU de sólo ceros cuenta como vacío', de(r, '1').some(x => x.alerta && x.obs.includes('sin CBU')), de(r, '1'));
  assert('bancarios v3: un CBU válido cargado en el número de cuenta se acepta', !alerta(r, '2'), de(r, '2'));
  assert('bancarios v3: cambio del dato de pago en el mes sale aparte', de(r, '2').some(x => x.cambio), de(r, '2'));
  assert('bancarios v3: la primera carga de quien ingresó en el mes no es un cambio', !de(r, '8').some(x => x.cambio) && r.notas.some(n => n.includes('1 ingresos del mes')), r.notas);
  assert('bancarios v3: con CBU y sin banco en el maestro se marca', de(r, '7').some(x => x.alerta && x.obs.includes('sin banco en el maestro')), de(r, '7'));
  assert('bancarios v3: por defecto el banco del maestro no se cruza con el CBU', !alerta(r, '6'), de(r, '6'));
  assert('bancarios: sin parámetros, nada sale como específico del cliente', r.parametrosCliente.length === 0);
  assert('bancarios: sin la tabla de bancos lo dice en el texto', de(r, '5').some(x => x.obs.includes('sin CBU')) && !r.error);

  const con = (cliente, motivos = {}) => correr(runM4pBancarios, tablas, { parametros: { cliente, motivos } });
  assert('cbu_en_numero_de_cuenta: sin el parámetro, el número de cuenta de 26 caracteres no es CBU', alerta(r, '3'), de(r, '3'));
  const nc = con({ cbu_en_numero_de_cuenta: true });
  assert('cbu_en_numero_de_cuenta: con el parámetro se lee el CBU del número de cuenta', !alerta(nc, '3') && nc.parametrosCliente.some(x => x.nombre === 'cbu_en_numero_de_cuenta'), de(nc, '3'));
  const cuil = con({ acredita_por_cuil: true });
  assert('acredita_por_cuil: sin CBU sale explicado y específico del cliente',
    de(cuil, '4').some(x => x.sugerencia === 'explicado' && x.especifico && x.obs.includes('CUIL')) && de(r, '4').some(x => x.sugerencia === 'real'), de(cuil, '4'));
  const cs = con({ cuenta_sueldo_por_numero: true });
  assert('cuenta_sueldo_por_numero: sin CBU con banco y número de cuenta sale explicado', de(cs, '5').some(x => x.sugerencia === 'explicado' && x.especifico), de(cs, '5'));
  // D-177: lo que el banco acredita sin CBU es un aviso, no un legajo para revisar por cada uno.
  const avisos = (res) => res.filas.filter(x => x.aviso);
  assert('sin CBU que se acredita por CUIL: no se marca al legajo, queda en la lista y sale un solo aviso',
    !alerta(cuil, '4') && !cuil.legajosAlerta.includes('4') && alerta(r, '4') && avisos(cuil).length === 1 && !avisos(cuil)[0].alerta && avisos(cuil)[0].legajo === ''
    && avisos(cuil)[0].obs.includes(`${cuil.filas.filter(x => x.sugerencia === 'explicado').length} legajos`) && !avisos(r).length, avisos(cuil));
  assert('sin CBU que se acredita por número de cuenta: se sigue contando, porque puede ser un exceptuado que no se cargó acá', alerta(cs, '5') && !avisos(cs).length, de(cs, '5'));
  const lasDos = con({ acredita_por_cuil: true, cuenta_sueldo_por_numero: true, cuenta_sueldo_excepciones: ['5'] });
  assert('con los dos parámetros prendidos, el exceptuado se sigue marcando', alerta(lasDos, '5') && de(lasDos, '5')[0].sugerencia === 'real' && !alerta(lasDos, '4'), de(lasDos, '5'));
  const sumCuil = summarizeM4pBancarios(cuil);
  assert('el aviso no cuenta legajos y el control no sale verde', sumCuil.unitsWithDiff === cuil.legajosAlerta.length && sumCuil.semaforoFloor === 'warn'
    && sumCuil.headline.includes('fuera de la cuenta de legajos'), sumCuil);
  const cambiado = correr(runM4pBancarios, { ...tablas, datos_pago: [dp('4', '7', '', '', '2026-11-10 09:00:00')], acumulado_largo: [acum[3]] }, { parametros: { cliente: { acredita_por_cuil: true } } });
  assert('sin CBU por CUIL y con el dato cambiado en el mes: el cambio se sigue marcando', cambiado.legajosAlerta.join() === '4' && de(cambiado, '4').some(x => x.cambio && x.alerta), cambiado.filas);
  const exc = con({ cuenta_sueldo_por_numero: true, cuenta_sueldo_excepciones: ['5'] }, { cuenta_sueldo_excepciones: 'cuenta de otro banco' });
  assert('cuenta_sueldo_excepciones: el legajo exceptuado sigue saliendo como probablemente real, con el motivo',
    de(exc, '5').some(x => x.sugerencia === 'real' && x.obs.includes('excepciones') && x.obs.includes('cuenta de otro banco'))
    && exc.parametrosCliente.some(x => x.nombre === 'cuenta_sueldo_excepciones'), de(exc, '5'));
  const cruce = con({ banco_maestro_es_pagador: true });
  assert('banco_maestro_es_pagador: con el parámetro se cruza el banco con los 3 primeros dígitos del CBU',
    de(cruce, '6').some(x => x.alerta && x.especifico && x.obs.includes('distinto de la entidad')) && !alerta(cruce, '8'), de(cruce, '6'));
  const sinFecha = correr(runM4pBancarios, { ...tablas, datos_pago: datos_pago.map(({ FEC_ULT_ACTUALIZAC, ...x }) => x) });
  assert('bancarios: sin FEC_ULT_ACTUALIZAC en el paquete lo dice', sinFecha.notas.some(n => n.includes('FEC_ULT_ACTUALIZAC')), sinFecha.notas);
}

// ── 07 Dotación (v3) ─────────────────────────────────────────────────────────

{
  const acum = [
    mes('1', '2026-10', 'IMP_NETO', 1000), mes('1', '2026-11', 'IMP_NETO', 1000),
    mes('2', '2026-10', 'IMP_NETO', 1000),
    fila('2', '2026-11-03', '2026-10-01', 'IMP_NETO', 300),          // pagado en noviembre, imputado a octubre (todavía en A)
    mes('3', '2026-11', 'IMP_NETO', 1000),                           // ingresó el 30/10, después del cierre de octubre
  ];
  const hist_empresas = [...hist(['1', '3']),
    { ID_EMPLEADO: '2', FEC_INICIO: '2020-01-01 00:00:00', FEC_FIN: '2026-10-31 00:00:00', ID_EMPRESA: 'A' },
    { ID_EMPLEADO: '2', FEC_INICIO: '2026-11-01 00:00:00', FEC_FIN: '', ID_EMPRESA: 'B' }];
  const fases_alta = [faseAlta('1'), faseAlta('2'), faseAlta('3', '2026-10-30')];
  const tablas = { acumulado_largo: acum, hist_empresas, fases_alta };
  const r = correr(runM4pDotacion, tablas, { empresas: ['A'] });
  assert('dotación v3: la empresa es la del último día del mes de imputación (el pago de octubre hecho en noviembre cuenta en A)',
    r.cuenta.actual === 3 && r.notas.some(n => n.includes('último día del mes de imputación')), { cuenta: r.cuenta, notas: r.notas });
  const f3 = r.filas.find(x => x.legajo === '3');
  assert('dotación v3: alta del mes = ingreso después del cierre del mes anterior', f3?.caso === 'Alta del mes' && f3.obs.includes('después del cierre'), f3);
  const filtrado = correr(runM4pDotacion, tablas, { empresas: ['A'], empresaExtraccion: 'A' });
  assert('dotación v3: si el portero filtró por empresa, corre con el criterio anterior y lo dice',
    filtrado.cuenta.actual === 2 && filtrado.notas.some(n => n.includes('criterio anterior')), { cuenta: filtrado.cuenta, notas: filtrado.notas });
  assert('dotación v3: avisa que la historia de empresas no trae la sociedad', r.notas.some(n => n.includes('ID_SOCIEDAD')), r.notas);
}

// Una baja del mes sin liquidación final no se esconde como "pase a otra empresa": Meta4 cierra la
// fila de empresa el día de la baja y la cuenta cuadraba sin que nadie viera que faltaba la final.
{
  const acum = [
    mes('1', '2026-10', 'IMP_NETO', 1000), mes('1', '2026-11', 'IMP_NETO', 1000),
    mes('2', '2026-10', 'IMP_NETO', 1000),                          // baja el 30/11, fila cerrada el 30/11, sin paga de noviembre
    mes('3', '2026-10', 'IMP_NETO', 1000),                          // pase a la empresa B el 1/11, sin baja
    mes('4', '2026-10', 'IMP_NETO', 1000),                          // no cobró en noviembre, sin baja ni pase
  ];
  const hist_empresas = [
    { ID_EMPLEADO: '1', FEC_INICIO: '2020-01-01 00:00:00', FEC_FIN: '', ID_EMPRESA: 'A' },
    { ID_EMPLEADO: '2', FEC_INICIO: '2020-01-01 00:00:00', FEC_FIN: '2026-11-30 00:00:00', ID_EMPRESA: 'A' },
    { ID_EMPLEADO: '3', FEC_INICIO: '2020-01-01 00:00:00', FEC_FIN: '2026-10-31 00:00:00', ID_EMPRESA: 'A' },
    { ID_EMPLEADO: '3', FEC_INICIO: '2026-11-01 00:00:00', FEC_FIN: '', ID_EMPRESA: 'B' },
    { ID_EMPLEADO: '4', FEC_INICIO: '2020-01-01 00:00:00', FEC_FIN: '', ID_EMPRESA: 'A' }];
  const fases_alta = [faseAlta('1'), faseAlta('2', '2020-01-01', '2026-11-30'), faseAlta('3'), faseAlta('4')];
  const r = correr(runM4pDotacion, { acumulado_largo: acum, hist_empresas, fases_alta }, { empresas: ['A'] });
  const f = Object.fromEntries(r.filas.filter(x => x.alerta).map(x => [x.legajo, x]));
  assert('dotación: la baja del mes sin liquidación final es un caso propio y a revisar, no un pase',
    f['2']?.caso === 'Baja del mes sin liquidación final' && f['2'].sugerencia === null, f['2']);
  assert('dotación: el pase real sigue explicado', f['3']?.sugerencia === 'explicado' && f['3'].obs.includes('pase a otra empresa'), f['3']);
  assert('dotación: quien no cobró y no tiene baja ni pase sigue a revisar', f['4']?.sugerencia === null && f['4'].obs.includes('Sin baja el mes anterior ni este'), f['4']);
  assert('dotación: la cuenta ya no cuadra y cuenta la baja sin liquidar', r.cuenta.cuadra === false && r.cuenta.bajasSinLiquidar === 1 && r.cuenta.pasesOut === 1, r.cuenta);
}

// Un alta del mes que no cobró tiene que aparecer: las altas se armaban sólo con los liquidados y la cuenta cuadraba.
{
  const cobra = (l) => [mes(l, '2026-10', 'IMP_NETO', 1000), mes(l, '2026-11', 'IMP_NETO', 1000)];
  const desde = (l, d, empresa = 'A') => ({ ID_EMPLEADO: l, FEC_INICIO: `${d} 00:00:00`, FEC_FIN: '', ID_EMPRESA: empresa });
  const base = { acumulado_largo: [...cobra('1'), ...cobra('2')], hist_empresas: hist(['1', '2']), fases_alta: [faseAlta('1'), faseAlta('2')] };
  const con = (altas, historia, opts, acum = []) => correr(runM4pDotacion, {
    acumulado_largo: [...base.acumulado_largo, ...acum], hist_empresas: [...base.hist_empresas, ...historia], fases_alta: [...base.fases_alta, ...altas] }, opts);

  const r = con([faseAlta('3', '2026-11-03')], [desde('3', '2026-11-03')]);
  const s = summarizeM4pDotacion(r);
  assert('dotación: el alta del mes sin ningún pago sale a revisar, sin sugerencia y con texto prudente',
    porLegajo(r)['3']?.alerta && porLegajo(r)['3'].sugerencia === null && porLegajo(r)['3'].obs.includes('Puede ser'), r.filas);
  assert('dotación: con un alta sin liquidar la cuenta no cuadra (espera 3, liquidó 2) y no sale en verde',
    !r.cuenta.cuadra && r.cuenta.esperado === 3 && r.cuenta.actual === 2 && r.cuenta.altasSinLiquidar === 1 && semaforoTierOf(s) !== 'ok', r.cuenta);

  assert('dotación: el que no cobró también se miró, así que "para revisar" no pasa a los evaluados', r.conteos.evaluados === 3 && /1 de 3 legajos/.test(s.headline), s.headline);
  const casiNadie = correr(runM4pDotacion, { acumulado_largo: [...cobra('1'), ...['2', '3', '4', '5'].map(l => mes(l, '2026-10', 'IMP_NETO', 1000))],
    hist_empresas: hist(['1', '2', '3', '4', '5']), fases_alta: ['1', '2', '3', '4', '5'].map(l => faseAlta(l)) });
  assert('dotación: cuatro que no cobraron y uno que sí son 4 para revisar de 5', casiNadie.conteos.alertas === 4 && casiNadie.conteos.evaluados === 5 && casiNadie.cuenta.actual === 1
    && semaforoTierOf(summarizeM4pDotacion(casiNadie)) === 'error', casiNadie.conteos);

  const tarde = con([faseAlta('3', '2026-11-29')], [desde('3', '2026-11-29')]);
  assert('dotación: quien ingresó después del último pago del mes se informa pero no se marca',
    porLegajo(tarde)['3']?.alerta === false && tarde.cuenta.cuadra && tarde.conteos.alertas === 0, tarde.filas);

  const tardeAnt = con([faseAlta('3', '2026-10-30')], [desde('3', '2026-10-30')]);
  assert('dotación: quien ingresó después de la liquidación anterior y tampoco cobró este mes sale a revisar', porLegajo(tardeAnt)['3']?.alerta === true, tardeAnt.filas);

  const enB = con([faseAlta('3', '2026-11-03')], [desde('3', '2026-11-03', 'B')], { empresas: ['A'] });
  assert('dotación: con corte por empresa, el alta sin liquidar de otra empresa no se marca', enB.cuenta.cuadra && !porLegajo(enB)['3'], enB.filas);
  const sinEmpresa = con([faseAlta('3', '2026-11-03')], [], { empresas: ['A'] });
  assert('dotación: con corte por empresa, el alta sin liquidar y sin empresa cargada se avisa en una nota',
    !porLegajo(sinEmpresa)['3'] && sinEmpresa.notas.some(n => n.includes('no tiene empresa')), sinEmpresa.notas);
  const cobroEnB = con([faseAlta('3', '2026-11-03')], [desde('3', '2026-11-03', 'B'), desde('3', '2026-11-29')], { empresas: ['A'] }, [mes('3', '2026-11', 'IMP_NETO', 500)]);
  assert('dotación: quien cobró en el mes en otra empresa de la base no figura como alta sin liquidar',
    porLegajo(cobroEnB)['3']?.caso !== 'Alta sin liquidar este mes', cobroEnB.filas);
  // Hoy está en A, pero su único pago del mes es de octubre, cuando estaba en B: no entra entre los liquidados de A.
  const pagoViejoEnB = con([faseAlta('3', '2026-10-29')], [desde('3', '2026-10-29', 'B'), desde('3', '2026-11-15')], { empresas: ['A'] },
    [fila('3', '2026-11-10', '2026-10-01', 'IMP_NETO', 500)]);
  assert('dotación: quien pasó a esta empresa y en el mes sólo cobró por la otra tampoco figura como alta sin liquidar',
    !porLegajo(pagoViejoEnB)['3'] && pagoViejoEnB.cuenta.cuadra && pagoViejoEnB.cuenta.actual === 2, pagoViejoEnB.filas);

  // Paga vencida: lo pagado el 3/11 es octubre, así que quien ingresó el 2/11 no podía estar.
  const vencido = (l) => [fila(l, '2026-10-05', '2026-09-01', 'IMP_NETO', 1000), fila(l, '2026-11-05', '2026-10-01', 'IMP_NETO', 1000)];
  const v = correr(runM4pDotacion, { acumulado_largo: [...vencido('1'), ...vencido('2')], hist_empresas: [...hist(['1', '2']), desde('3', '2026-11-02'), desde('4', '2026-10-02')],
    fases_alta: [...base.fases_alta, faseAlta('3', '2026-11-02'), faseAlta('4', '2026-10-02')] });
  assert('dotación: si en noviembre se paga octubre, el ingreso de noviembre no se marca y el de octubre sin cobrar sí',
    porLegajo(v)['3']?.alerta === false && porLegajo(v)['4']?.alerta === true, v.filas);

  // Una corrida guardada antes no trae el dato nuevo: se resume igual, sin inventar nada.
  const { altasSinLiquidar, ...cuentaVieja } = con([], []).cuenta;
  assert('dotación: una corrida vieja sin el dato de altas sin liquidar se resume igual',
    semaforoTierOf(summarizeM4pDotacion({ ...con([], []), cuenta: cuentaVieja })) === 'ok');
}

// ── 17 Netos imposibles (v3): tolerancia de 1 peso ───────────────────────────

{
  const conceptos = [{ ID_CONCEPTO: '9000', NOMBRE_LARGO: 'NETO', N_ACUMULADO: 'IMP_NETO' }, { ID_CONCEPTO: '8900', NOMBRE_LARGO: 'TOTAL HABERES', N_ACUMULADO: 'TOT_HAB' }];
  const totales = [{ ID_TOTAL: '1', N_TOTAL: 'Haberes' }];
  const normas = [{ ID_CONCEPTO: '8900', SALIDA_TOTAL: '', ID_TOTAL: '1' }];
  const par = (l, neto, hab) => [mes(l, '2026-11', 'IMP_NETO', neto), mes(l, '2026-11', 'TOT_HAB', hab)];
  const r = correr(runM4pNetosImposibles, { acumulado_largo: [...par('1', 100.99, 100), ...par('2', 101.5, 100), ...par('3', -0.5, 0), ...par('4', 0.8, 100)], conceptos, totales, normas });
  const f = porLegajo(r);
  assert('netos imposibles v3: 99 centavos de más no se marcan; un peso y medio sí', !f['1'] && f['2']?.obs.includes('mayor'), r.filas);
  assert('netos imposibles v3: neto en cero hasta un peso con haberes se marca; medio peso negativo sin haberes no', f['4']?.obs.includes('cero') && !f['3'], r.filas);
}

// ── 18 Acumuladores negativos (v3) y sus parámetros ──────────────────────────

{
  const conceptos = [
    { ID_CONCEPTO: '8900', NOMBRE_LARGO: 'TOTAL HABERES', N_ACUMULADO: 'TOT_HAB' },
    { ID_CONCEPTO: '8950', NOMBRE_LARGO: 'TOTAL LICENCIAS', N_ACUMULADO: 'TOT_LIC' },
    { ID_CONCEPTO: '8960', NOMBRE_LARGO: 'TOTAL RETENCIONES', N_ACUMULADO: 'TOT_RET' },
    { ID_CONCEPTO: '5010', NOMBRE_LARGO: 'IMPUESTO A LAS GANANCIAS', N_ACUMULADO: 'IMP_IG' },
    { ID_CONCEPTO: '7100', NOMBRE_LARGO: 'ACUMULADO PRESENTISMO', N_ACUMULADO: 'ACU_PRES' },
    { ID_CONCEPTO: '7200', NOMBRE_LARGO: 'ACUMULADO DIFERENCIAS', N_ACUMULADO: 'ACU_DIF' },
    { ID_CONCEPTO: '2100', NOMBRE_LARGO: 'DIAS NO TRABAJADOS', N_ACUMULADO: 'DNT' },
  ];
  const normas = ['8900', '8950', '8960'].map((id, i) => ({ ID_CONCEPTO: id, SALIDA_TOTAL: '', ID_TOTAL: String(i + 1) }));
  const totales = [{ ID_TOTAL: '1', N_TOTAL: 'Haberes' }, { ID_TOTAL: '2', N_TOTAL: 'Licencias' }, { ID_TOTAL: '3', N_TOTAL: 'Retenciones' }];
  const n = (l, col, v) => mes(l, '2026-11', col, v);
  const acum = [
    n('1', 'TOT_LIC', -10),
    n('2', 'TOT_RET', -50), n('2', 'IMP_IG', -60),
    n('3', 'TOT_RET', -50),
    n('4', 'ACU_PRES', -20),
    n('5', 'ACU_PRES', -20),
    n('6', 'ACU_PRES', -20), n('6', 'DNT', 2),
    n('7', 'ACU_DIF', -30),
  ];
  const ausentismos = [{ ID_EMPLEADO: '4', FEC_INICIO: '2026-10-20 00:00:00', FEC_FIN: '2026-10-22 00:00:00', ID_TIPO_AUSENTISMO: '1' }];
  const tablas = { acumulado_largo: acum, conceptos, normas, totales, ausentismos };
  const r = correr(runM4pNegativos, tablas);
  const legs = (res) => [...new Set(res.filas.map(x => x.legajo))].sort().join();
  assert('negativos v3: no marca totales de licencias, retenciones explicadas por la devolución de Ganancias ni presentismo con ausencias',
    legs(r) === '3,5,6,7', r.filas);
  assert('negativos v3: la ausencia del mes anterior (tabla de ausentismos) explica el presentismo', !r.filas.some(x => x.legajo === '4'));
  const aus = correr(runM4pNegativos, tablas, { parametros: { cliente: { ausencias_en_liquidacion: true } } });
  assert('ausencias_en_liquidacion: los días no trabajados de la liquidación cuentan como ausencia', legs(aus) === '3,5,7' && aus.parametrosCliente.some(x => x.nombre === 'ausencias_en_liquidacion'), aus.filas);
  const dis = correr(runM4pNegativos, tablas, { parametros: { cliente: { columnas_negativas_por_diseno: ['acu_dif'] } } });
  assert('columnas_negativas_por_diseno: la columna declarada no se marca (sin distinguir mayúsculas)', legs(dis) === '3,5,6' && dis.parametrosCliente.some(x => x.nombre === 'columnas_negativas_por_diseno'), dis.filas);
  const sinAus = correr(runM4pNegativos, { ...tablas, ausentismos: undefined });
  assert('negativos: sin la tabla de ausentismos, sólo mira el egreso y lo dice', sinAus.filas.some(x => x.legajo === '4' && x.obs.includes('no trae ausentismos')), sinAus.filas);
}

// ── Tablas que sumó el portero (v3): nombres y columnas exactos ──────────────

{
  const csv = (lineas) => '﻿' + lineas.join('\r\n') + '\r\n';
  const ARCH = {
    'netos_base.csv': csv(['legajo;sociedad;fec_pago;fec_imputacion;importe;id_concepto', '6;S1;2026-10-28 00:00:00;2026-10-01 00:00:00;1000.00;9000']),
    'hist_empresas_base.csv': csv(['ID_SOCIEDAD;ID_EMPLEADO;FEC_ALTA_EMPLEADO;FEC_INICIO;FEC_FIN;ID_EMPRESA', 'S1;6;2020-01-01 00:00:00;2020-01-01 00:00:00;;B']),
    'sobregiros_historia.csv': csv(['legajo;sociedad;fec_pago;fec_imputacion;tp_pago;tp_imput;tabla;columna;id_concepto;valor', '1;S1;2024-03-28 00:00:00;2024-03-01 00:00:00;1;1;RL;SOB;8508;100.00']),
    'datos_pago.csv': csv(['ID_EMPLEADO;ID_DATO_PAGO;FEC_INICIO;FEC_FIN;id_banco;NUM_CUENTA;ID_FORMA_PAGO;CBU;FEC_ULT_ACTUALIZAC;ID_USUARIO', '1;1;2020-01-01 00:00:00;;7;123;1;;2026-11-10 09:00:00;ERVITI']),
    'bancos.csv': csv(['ID_BANCO;N_BANCO', '7;BANCO DE PRUEBA']),
    'cod_condici.csv': csv(['ID_COD_CONDICI;N_COD_CONDICI', '2;Jubilado']),
    'formulas_vigentes.csv': csv(['ID_CONCEPTO;LONG_INFO', '6034;SAC sobre acuerdos']),
    'hist_empresas.csv': csv(['ID_SOCIEDAD;ID_EMPLEADO;FEC_ALTA_EMPLEADO;FEC_INICIO;FEC_FIN;ID_EMPRESA', 'S1;1;2020-01-01 00:00:00;2020-01-01 00:00:00;;A']),
  };
  const files = Object.entries(ARCH).map(([name, text]) => ({ name, webkitRelativePath: `PAQUETE/${name}`, text: async () => text }));
  const carga = await leerCarga(files);
  assert('portero v3: las tres tablas nuevas se reconocen, como extra', ['netos_base', 'hist_empresas_base', 'sobregiros_historia'].every(t => carga.tablas[t]?.length === 1 && PAQUETE_TABLAS[t].extra),
    Object.keys(carga.tablas));
  assert('portero v3: ninguna tabla queda con columnas de menos', Object.keys(carga.faltantesPorTabla).length === 0, carga.faltantesPorTabla);
  const nb = carga.tablas.netos_base[0], hb = carga.tablas.hist_empresas_base[0], sh = carga.tablas.sobregiros_historia[0];
  assert('portero v3: netos_base se lee con legajo, sociedad, fechas, importe e id_concepto',
    nb.legajo === '6' && nb.sociedad === 'S1' && nb.importe === '1000.00' && nb.id_concepto === '9000' && nb.fec_imputacion.startsWith('2026-10-01'), nb);
  assert('portero v3: hist_empresas_base trae ID_SOCIEDAD y FEC_ALTA_EMPLEADO', hb.ID_SOCIEDAD === 'S1' && hb.ID_EMPRESA === 'B' && hb.FEC_ALTA_EMPLEADO.startsWith('2020'), hb);
  assert('portero v3: sobregiros_historia acepta el importe como "valor" (se lee como importe)', sh.importe === '100.00' && sh.columna === 'SOB' && sh.id_concepto === '8508', sh);
  const dpr = carga.tablas.datos_pago[0];
  assert('portero v3: datos_pago con FEC_ULT_ACTUALIZAC, ID_USUARIO, ID_BANCO (aunque venga en minúscula) y NUM_CUENTA',
    dpr.FEC_ULT_ACTUALIZAC.startsWith('2026-11-10') && dpr.ID_USUARIO === 'ERVITI' && dpr.ID_BANCO === '7' && dpr.NUM_CUENTA === '123', dpr);
  assert('portero v3: bancos, cod_condici y formulas_vigentes con sus nombres de columna',
    carga.tablas.bancos[0].N_BANCO === 'BANCO DE PRUEBA' && carga.tablas.cod_condici[0].N_COD_CONDICI === 'Jubilado' && carga.tablas.formulas_vigentes[0].LONG_INFO === 'SAC sobre acuerdos');
  assert('portero v3: hist_empresas con ID_SOCIEDAD', carga.tablas.hist_empresas[0].ID_SOCIEDAD === 'S1');
  const sinImporte = await leerCarga([{ name: 'sobregiros_historia.csv', text: async () => csv(['legajo;fec_pago;columna;monto', '1;2024-03-28 00:00:00;SOB;100']) }]);
  assert('portero v3: sin importe ni valor, la tabla queda con la columna faltante a la vista',
    sinImporte.faltantesPorTabla.sobregiros_historia?.join() === 'importe o valor', sinImporte.faltantesPorTabla);
  const pq = armarPaquete(sinImporte.tablas, {});
  assert('portero v3: una tabla nueva sin sus columnas no se usa (criterio anterior)', pq.sobregirosHistoria === null);
}
{
  // 01 con corte del portero: el mes anterior en otra empresa sale de netos_base.
  const acum = [];
  for (const m of MESES_01) acum.push(mes('1', m, 'IMP_SUELDO', 1000), mes('1', m, 'IMP_NETO', 1000));
  // 6: en octubre cobró en la empresa B (fuera del corte del portero); en noviembre, en A.
  acum.push(mes('6', '2026-11', 'IMP_SUELDO', 1000), mes('6', '2026-11', 'IMP_NETO', 1050));
  const nbase = (l, m, imp, conc, soc = 'S1') => ({ legajo: l, sociedad: soc, fec_pago: `${m}-28 00:00:00`, fec_imputacion: `${m}-01 00:00:00`, importe: String(imp), id_concepto: conc });
  const netos_base = [
    nbase('6', '2026-10', 1000, '9000'),
    nbase('6', '2026-10', 999, '8450'),          // otro concepto: no es el neto de este legajo
    nbase('6', '2026-10', 777, '9000', 'S9'),    // mismo número en otra sociedad: otra persona
    nbase('6', '2026-11', 1050, '9000'),         // ya está en el acumulado del corte: no se suma dos veces
    nbase('1', '2026-10', 1000, '9000'),         // ídem
  ].map(r => ({ ...r }));
  const conSoc = acum.map(r => ({ ...r, sociedad: 'S1' }));
  const hist_empresas = hist(['1', '6']);
  const hist_empresas_base = [...hist(['1']),
    { ID_SOCIEDAD: 'S1', ID_EMPLEADO: '6', FEC_INICIO: '2020-01-01 00:00:00', FEC_FIN: '2026-10-31 00:00:00', ID_EMPRESA: 'B' },
    { ID_SOCIEDAD: 'S1', ID_EMPLEADO: '6', FEC_INICIO: '2026-11-01 00:00:00', FEC_FIN: '', ID_EMPRESA: 'A' }];
  const fases_alta = [faseAlta('1'), faseAlta('6')];
  const tablas = { ...NETOS_TABLAS, acumulado_largo: conSoc, hist_empresas, fases_alta, netos_base, hist_empresas_base };
  const r = correr(runM4pNetos, tablas, { empresas: ['A'], empresaExtraccion: 'A' });
  const f = porLegajo(r);
  assert('netos_base: el neto del mes anterior cobrado en otra empresa se suma, sólo del 9000, de la misma sociedad y sin duplicar',
    f['6'] && cerca(f['6'].otraEmpresa, 1000) && cerca(f['6'].varPct, 5) && f['1'] && f['1'].otraEmpresa === null && cerca(f['1'].varPct, 0), { f6: f['6'], f1: f['1'] });
  assert('netos_base: la nota dice que el mes anterior se busca en toda la base', r.notas.some(n => n.includes('netos_base') && n.includes('todas las empresas')), r.notas);
  const sinTabla = correr(runM4pNetos, { ...tablas, netos_base: undefined }, { empresas: ['A'], empresaExtraccion: 'A' });
  assert('netos_base: sin la tabla, como hoy: el mes anterior sólo en esa empresa, y lo dice',
    !porLegajo(sinTabla)['6']?.otraEmpresa && sinTabla.notas.some(n => n.includes('no trae netos_base')), sinTabla.notas);
  const con8450 = correr(runM4pNetos, { ...tablas, acumulado_largo: [...conSoc, mes('6', '2026-11', 'IMP_NETO2', 1050, { sociedad: 'S1' })] },
    { empresas: ['A'], empresaExtraccion: 'A', parametros: { empresas: { A: { neto_por_concepto: 8450 } } } });
  assert('netos_base: con neto_por_concepto, toma las filas de ese concepto', cerca(porLegajo(con8450)['6']?.otraEmpresa, 999), porLegajo(con8450)['6']);
}
{
  // 07 con corte del portero: historia de toda la base y pagos fuera del corte.
  const acum = [
    mes('1', '2026-10', 'IMP_NETO', 1000), mes('1', '2026-11', 'IMP_NETO', 1000),
    mes('2', '2026-10', 'IMP_NETO', 1000),
    mes('3', '2026-11', 'IMP_NETO', 1000),
  ];
  // El pago del 03/11 a 2, imputado a octubre, el portero lo dejó afuera (el 03/11 ya estaba en B).
  const netos_base = [{ legajo: '2', sociedad: '', fec_pago: '2026-11-03 00:00:00', fec_imputacion: '2026-10-01 00:00:00', importe: '300', id_concepto: '9000' }];
  const hist_empresas = [...hist(['1', '3']), { ID_EMPLEADO: '2', FEC_INICIO: '2020-01-01 00:00:00', FEC_FIN: '2026-10-31 00:00:00', ID_EMPRESA: 'A' }];
  const hist_empresas_base = [...hist(['1', '3']).map(h => ({ ...h, ID_SOCIEDAD: 'S1' })),
    { ID_SOCIEDAD: 'S1', ID_EMPLEADO: '2', FEC_INICIO: '2020-01-01 00:00:00', FEC_FIN: '2026-10-31 00:00:00', ID_EMPRESA: 'A' },
    { ID_SOCIEDAD: 'S1', ID_EMPLEADO: '2', FEC_INICIO: '2026-11-01 00:00:00', FEC_FIN: '', ID_EMPRESA: 'B' }];
  const fases_alta = [faseAlta('1'), faseAlta('2'), faseAlta('3', '2026-10-30')];
  const tablas = { acumulado_largo: acum, hist_empresas, fases_alta, netos_base, hist_empresas_base };
  const r = correr(runM4pDotacion, tablas, { empresas: ['A'], empresaExtraccion: 'A' });
  assert('hist_empresas_base: con corte del portero, la empresa es la del último día del mes de imputación (el pago de octubre hecho en noviembre cuenta en A)',
    r.cuenta.actual === 3 && r.notas.some(n => n.includes('hist_empresas_base') && n.includes('último día del mes de imputación')), { cuenta: r.cuenta, notas: r.notas });
  assert('hist_empresas_base: trae ID_SOCIEDAD, así que no avisa que falta', !r.notas.some(n => n.includes('no trae la sociedad')), r.notas);
  const sinScript = correr(runM4pDotacion, { ...tablas, empresaExtraccion: undefined }, { empresaExtraccion: 'A' });
  assert('hist_empresas_base: sin empresas marcadas, toma la del corte del portero', sinScript.cuenta.actual === 3, sinScript.cuenta);
  const sinTabla = correr(runM4pDotacion, { ...tablas, hist_empresas_base: undefined }, { empresas: ['A'], empresaExtraccion: 'A' });
  assert('hist_empresas_base: sin la tabla, criterio anterior y lo dice', sinTabla.cuenta.actual === 2 && sinTabla.notas.some(n => n.includes('hist_empresas_base') && n.includes('criterio anterior')), sinTabla.notas);
}
{
  // 04 con la historia completa: el sobregiro que cierra un recupero de más está antes de los 14 meses.
  const conceptos = [
    { ID_CONCEPTO: '8508', NOMBRE_LARGO: 'AJUSTE NETO NEGATIVO', N_ACUMULADO: 'SOB' },
    { ID_CONCEPTO: '8505', NOMBRE_LARGO: 'RECUPERO NETO NEGATIVO', N_ACUMULADO: 'REC' },
    { ID_CONCEPTO: '9000', NOMBRE_LARGO: 'LIQUIDO', N_ACUMULADO: 'IMP_NETO' },
  ];
  const acum = [];
  for (const l of ['1', '2']) for (const m of ['2025-12', '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11']) acum.push(mes(l, m, 'IMP_NETO', 1000));
  acum.push(mes('1', '2026-06', 'REC', 200), mes('2', '2026-06', 'REC', 200));
  const sh = (l, m, col, v, extra = {}) => ({ legajo: l, sociedad: 'S1', fec_pago: `${m}-28 00:00:00`, fec_imputacion: `${m}-01 00:00:00`, columna: col, id_concepto: col === 'SOB' ? '8508' : '8505', importe: String(v), ...extra });
  const sobregiros_historia = [
    sh('1', '2024-06', 'SOB', 200),                // 1: sobregiro de hace dos años, recuperado en junio: plazo largo
    sh('1', '2026-06', 'REC', 200),
    sh('2', '2026-06', 'REC', 200),                // 2: no hay sobregiro en toda la historia
    sh('2', '2024-06', 'SOB', 200, { sociedad: 'S9' }),   // mismo número en otra sociedad: otra persona
  ];
  const conSoc = acum.map(r => ({ ...r, sociedad: 'S1' }));
  const rl_columnas = ['SOB', 'REC', 'IMP_NETO'].map(columna => ({ tabla: 'RL', columna }));
  const tablas = { acumulado_largo: conSoc, conceptos, sobregiros_historia, rl_columnas };
  const r = correr(runM4pSobregiros, tablas);
  const f = porLegajo(r);
  assert('sobregiros_historia: busca el sobregiro que cierra el recupero de más en toda la historia, sin límite de 14 meses',
    f['1']?.obs.includes('lo cierra un sobregiro de 2024-06') && f['1'].obs.includes('más de 12'), f['1']);
  assert('sobregiros_historia: un sobregiro de otra sociedad con el mismo número no lo explica', f['2']?.obs.includes('la historia completa'), f['2']);
  assert('sobregiros_historia: la nota dice de dónde sale la historia', r.notas.some(n => n.includes('sobregiros_historia')), r.notas);
  const sinTabla = correr(runM4pSobregiros, { ...tablas, sobregiros_historia: undefined });
  assert('sobregiros_historia: sin la tabla, como hoy: sólo lo que trae el acumulado, y lo dice',
    porLegajo(sinTabla)['1']?.obs.includes('no hay sobregiro anterior') && sinTabla.notas.some(n => n.includes('no trae sobregiros_historia')), sinTabla.notas);
}

// ── Correcciones de la auditoría del port ────────────────────────────────────

{
  // 1. Los parámetros por empresa se resuelven por la empresa de CADA legajo,
  //    aunque en la pantalla no haya ninguna empresa marcada.
  const { readFileSync } = await import('node:fs');
  const seed = JSON.parse(readFileSync('./hya-controles-config.seed.json', 'utf8'));
  const cfgDe = (code) => seed.controlConfigs.find(c => c.clientCode === code && c.controlId === PARAMETROS_CONFIG_ID).params;

  const conceptos = [{ ID_CONCEPTO: '9000', NOMBRE_LARGO: 'LIQUIDO', N_ACUMULADO: 'IMP_NETO' }];
  const formas_pago = [{ ID_FORMA_PAGO: '1', N_FORMA_PAGO: 'Transferencia bancaria' }];
  const dp = (l) => ({ ID_EMPLEADO: l, ID_DATO_PAGO: '1', FEC_INICIO: '2020-01-01 00:00:00', FEC_FIN: '', ID_BANCO: '7', ID_FORMA_PAGO: '1', CBU: '', NUM_CUENTA: '', FEC_ULT_ACTUALIZAC: '2020-01-01 00:00:00' });
  const tablas = {
    acumulado_largo: ['1', '2'].map(l => mes(l, '2026-11', 'IMP_NETO', 1000)), conceptos, formas_pago,
    datos_pago: [dp('1'), dp('2')], fases_alta: [faseAlta('1'), faseAlta('2')],
    hist_empresas: [...hist(['1'], 'TF'), ...hist(['2'], 'BA')],
  };
  const de = (res, l) => res.filas.filter(x => x.legajo === l);
  for (const [txt, empresas] of [['sin empresas marcadas', []], ['con BA y TF marcadas juntas', ['BA', 'TF']]]) {
    const r = correr(runM4pBancarios, tablas, { parametros: cfgDe('CARRIER'), empresas });
    assert(`auditoría 1 (CARRIER, ${txt}): acredita_por_cuil de TF se aplica al legajo de TF y no al de BA`,
      de(r, '1').some(x => x.sugerencia === 'explicado' && x.especifico && x.obs.includes('CUIL'))
      && de(r, '2').some(x => x.sugerencia === 'real' && !x.especifico), r.filas);
    const pc = r.parametrosCliente.find(x => x.nombre === 'acredita_por_cuil');
    assert(`auditoría 1 (CARRIER, ${txt}): "específico del cliente" dice a qué empresa aplica`,
      pc && pc.origen === 'empresa TF' && pc.empresas.join() === 'TF'
      && summarizeM4pAportes(r).insights.some(i => i.label.includes('acredita_por_cuil') && i.label.includes('empresa TF')), r.parametrosCliente);
  }
  const pq = armarPaquete(tablas, { parametros: cfgDe('CARRIER') });
  const niveles = pq.parametrosPorNivel();
  assert('auditoría 1: sin empresas marcadas, la pantalla lista los parámetros de cada empresa (no "todos como la norma")',
    niveles.some(d => d.nombre === 'cbu_en_numero_de_cuenta' && d.origen === 'empresa BA')
    && niveles.some(d => d.nombre === 'acredita_por_cuil' && d.origen === 'empresa TF'), niveles);
  assert('auditoría 1: paramsDe resuelve norma → cliente → empresa del legajo',
    pq.param('acredita_por_cuil', '1', '2026-11') === true && pq.param('acredita_por_cuil', '2', '2026-11') === false
    && pq.param('cbu_en_numero_de_cuenta', '2', '2026-11') === true && pq.param('acredita_por_cuil') === false);

  // GSMA sin GS marcada: el 17 mide el 8450 en los legajos de GS y el 9000 en los demás.
  const conceptos17 = [
    { ID_CONCEPTO: '9000', NOMBRE_LARGO: 'LIQUIDO', N_ACUMULADO: 'IMP_NETO' },
    { ID_CONCEPTO: '8450', NOMBRE_LARGO: 'NETO A PAGAR', N_ACUMULADO: 'IMP_NETO2' },
    { ID_CONCEPTO: '1000', NOMBRE_LARGO: 'SUELDO BASICO', N_ACUMULADO: 'IMP_SUELDO' },
    { ID_CONCEPTO: '8900', NOMBRE_LARGO: 'TOTAL HABERES', N_ACUMULADO: 'IMP_SUELDO' },
  ];
  const t17 = {
    conceptos: conceptos17, totales: [{ ID_TOTAL: '1', N_TOTAL: 'Haberes' }],
    normas: [{ ID_CONCEPTO: '1000', SALIDA_TOTAL: '10', ID_TOTAL: '' }, { ID_CONCEPTO: '8900', SALIDA_TOTAL: '', ID_TOTAL: '1' }],
    acumulado_largo: [
      mes('1', '2026-11', 'IMP_SUELDO', 1000), mes('1', '2026-11', 'IMP_NETO2', -10), mes('1', '2026-11', 'IMP_NETO', 500),   // GS
      mes('2', '2026-11', 'IMP_SUELDO', 1000), mes('2', '2026-11', 'IMP_NETO', -10), mes('2', '2026-11', 'IMP_NETO2', 500),   // otra empresa
      mes('3', '2026-11', 'IMP_SUELDO', 1000), mes('3', '2026-11', 'IMP_NETO', 500), mes('3', '2026-11', 'IMP_NETO2', -10),   // otra empresa
    ],
    hist_empresas: [...hist(['1'], 'GS'), ...hist(['2', '3'], 'MA')],
  };
  const r17 = correr(runM4pNetosImposibles, t17, { parametros: cfgDe('GSMA') });
  const marcados = r17.filas.filter(x => x.alerta).map(x => x.legajo).sort().join();
  assert('auditoría 1 (GSMA sin GS marcada): el 17 mide el 8450 en GS y el 9000 en las otras empresas',
    marcados === '1,2' && r17.filas.find(x => x.legajo === '1').especifico && !r17.filas.find(x => x.legajo === '2').especifico, r17.filas);
  assert('auditoría 1 (GSMA): neto_por_concepto sale como específico de la empresa GS',
    r17.parametrosCliente.some(x => x.nombre === 'neto_por_concepto' && x.origen === 'empresa GS' && x.empresas.join() === 'GS'), r17.parametrosCliente);
}
{
  // 2. cuenta_sueldo_excepciones (legajos) no viaja en el seed exportado.
  const params = {
    cliente: { cuenta_sueldo_por_numero: true, cuenta_sueldo_excepciones: ['5', '6'] },
    empresas: { BA: { cuenta_sueldo_excepciones: ['7'], acredita_por_cuil: true } },
    motivos: { cuenta_sueldo_excepciones: 'cuenta de otro banco', acredita_por_cuil: 'así acredita el banco' },
  };
  const limpio = parametrosParaSeed(params);
  assert('auditoría 2: parametrosParaSeed saca las excepciones de la capa del cliente y de cada empresa, y deja el resto',
    !JSON.stringify(limpio).includes('"cuenta_sueldo_excepciones":[') && limpio.cliente.cuenta_sueldo_por_numero === true
    && limpio.empresas.BA.acredita_por_cuil === true, limpio);
  assert('auditoría 2: el motivo de las excepciones tampoco viaja, y el de los demás parámetros sí',
    !('cuenta_sueldo_excepciones' in limpio.motivos) && limpio.motivos.acredita_por_cuil === 'así acredita el banco', limpio);
  assert('auditoría 2: no toca la config guardada en el navegador', params.cliente.cuenta_sueldo_excepciones.length === 2 && params.empresas.BA.cuenta_sueldo_excepciones[0] === '7');
  assert('auditoría 2: el editor lo dice junto al parámetro', /navegador/.test(PARAM_DEFS.cuenta_sueldo_excepciones.soloLocal || ''));

  // De punta a punta: se guarda en el navegador, se exporta el seed, se vuelve a importar.
  const { createClient, saveControlConfig, getControlConfig } = await import('./js/db.js');
  const { buildSeedExport } = await import('./js/seed/exportSeed.js');
  const { applySeed } = await import('./js/seed/importSeed.js');
  await createClient('Cliente de prueba', '', { code: 'PRUEBA', sourceSystem: 'meta4' });
  await saveControlConfig('PRUEBA', PARAMETROS_CONFIG_ID, { status: 'activo', params });
  const seedExp = await buildSeedExport('Erviti');
  const cc = seedExp.controlConfigs.find(c => c.clientCode === 'PRUEBA' && c.controlId === PARAMETROS_CONFIG_ID);
  assert('auditoría 2: el seed exportado lleva los parámetros sin las excepciones',
    cc && cc.params.cliente.cuenta_sueldo_por_numero === true && !JSON.stringify(cc.params).includes('"cuenta_sueldo_excepciones":['), cc);
  const local = await getControlConfig('PRUEBA', PARAMETROS_CONFIG_ID);
  assert('auditoría 2: en el navegador de quien las cargó siguen estando', local.params.cliente.cuenta_sueldo_excepciones.join() === '5,6');
  const res = await applySeed(seedExp);
  assert('auditoría 2: reimportar ese seed no las pisa ni lo marca como ajuste local distinto',
    !res.configOverrides.some(o => o.clientCode === 'PRUEBA') && (await getControlConfig('PRUEBA', PARAMETROS_CONFIG_ID)).params.cliente.cuenta_sueldo_excepciones.join() === '5,6', res.configOverrides);
}
{
  // 3. 02 con el tope de una sociedad vacío: esa sociedad no se controla (nunca tope 0).
  const apS = (l, soc, col, v) => mes(l, '2026-11', col, v, { sociedad: soc });
  const apoS = (l, soc, rem, jub, ley, os) => [apS(l, soc, 'TOT_CAP', rem), apS(l, soc, 'AP_JUB', jub), apS(l, soc, 'AP_LEY', ley), apS(l, soc, 'AP_OS', os)];
  const tope = (soc, valor) => ({ ID_SOCIEDAD: soc, ID_CONCEPTO: '606', NOMBRE_LARGO: 'TOPE APORTES', FEC_INICIO: '2026-09-01 00:00:00', FEC_FIN: '', VALOR: valor });
  const base = { ...AP_TABLAS, fases_alta: [faseAlta('1'), faseAlta('2'), faseAlta('3')],
    acumulado_largo: [...apoS('1', 'S1', 1000, 110, 30, 30), ...apoS('2', 'S1', 1000, 110, 30, 30), ...apoS('3', 'S2', 1000, 110, 30, 30)] };
  const mixto = correr(runM4pAportes, { ...base, val_sociedad: [tope('S1', ''), tope('S2', '2000')] });
  assert('auditoría 3: con el VALOR del tope vacío, los legajos de esa sociedad no se marcan como reales',
    !mixto.error && !mixto.filas.some(x => ['1', '2'].includes(x.legajo) && x.alerta) && mixto.conteos.evaluados === 1 && mixto.sinControlar === 2, mixto);
  assert('auditoría 3: la nota dice qué sociedad no corrió y por qué',
    mixto.notas.some(n => n.includes('No corrió para la sociedad S1') && n.includes('vacío')), mixto.notas);
  assert('auditoría 3: con legajos sin controlar el semáforo no sale verde', summarizeM4pAportes(mixto).semaforoFloor === 'warn');
  const todos = correr(runM4pAportes, { ...base, val_sociedad: [tope('S1', ''), tope('S2', '  ')] });
  assert('auditoría 3: si ninguna sociedad tiene tope, el 02 no corre y lo dice (no 0)', todos.error?.includes('vacío'), todos);
}
{
  // 4. 06 sin las columnas ID_BANCO / NUM_CUENTA en datos_pago.
  const conceptos = [{ ID_CONCEPTO: '9000', NOMBRE_LARGO: 'LIQUIDO', N_ACUMULADO: 'IMP_NETO' }];
  const formas_pago = [{ ID_FORMA_PAGO: '1', N_FORMA_PAGO: 'Transferencia bancaria' }];
  const CBU = armarCbu('0070003', '0000000000001');
  const datos_pago = [{ ID_EMPLEADO: '1', ID_DATO_PAGO: '1', FEC_INICIO: '2020-01-01 00:00:00', FEC_FIN: '', ID_FORMA_PAGO: '1', CBU, FEC_ULT_ACTUALIZAC: '2020-01-01 00:00:00' }];
  const tablas = { acumulado_largo: [mes('1', '2026-11', 'IMP_NETO', 1000)], conceptos, formas_pago, datos_pago, fases_alta: [faseAlta('1')] };
  const r = correr(runM4pBancarios, tablas, { parametros: { cliente: { banco_maestro_es_pagador: true } } });
  assert('auditoría 4: sin ID_BANCO, una transferencia con CBU válido no sale "sin banco en el maestro"',
    !r.filas.some(x => x.alerta && !x.cambio), r.filas);
  assert('auditoría 4: sin ID_BANCO lo dice en las notas (ni se cruza el banco con el CBU)',
    r.notas.some(n => n.includes('ID_BANCO') && n.includes('no se controla')), r.notas);
  assert('auditoría 4: sin NUM_CUENTA lo dice en las notas', r.notas.some(n => n.includes('NUM_CUENTA')), r.notas);
  const conBanco = correr(runM4pBancarios, { ...tablas, datos_pago: datos_pago.map(x => ({ ...x, ID_BANCO: '' })) });
  assert('auditoría 4: con la columna ID_BANCO y vacía, sí se marca', conBanco.filas.some(x => x.alerta && x.obs.includes('sin banco en el maestro')), conBanco.filas);
}
{
  // 5. El texto de "no hay nada que medir" se escapa (puede traer el nombre de un concepto del cliente).
  const prevDoc = globalThis.document;
  globalThis.document = { ...prevDoc, createElement: () => ({ className: '', innerHTML: '' }) };
  const hijos = [];
  const container = { innerHTML: '', appendChild: (el) => hijos.push(el) };
  renderM4pSobregirosResults({ controlId: 'm4p_sobregiros', period: '2026-11', sinDato: 'el cliente no tiene conceptos de sobregiro (<img src=x onerror=alert(1)>)', conteos: { evaluados: 0, alertas: 0 }, filas: [] }, container);
  globalThis.document = prevDoc;
  const html = hijos.map(h => h.innerHTML).join('');
  assert('auditoría 5: sinDato se escapa antes de ir al HTML', html.includes('&lt;img') && !html.includes('<img'), html);
}

// ── Semáforo con techo (16 avisa sin frenar) ─────────────────────────────────

{
  const base = { status: 'warning', unit: 'legajo', unitsTotal: 10, unitsWithDiff: 8 };
  assert('semáforo: 8 de 10 sin techo es rojo', semaforoTierOf(base) === 'error');
  assert('semáforo: con techo de aviso queda amarillo', semaforoTierOf({ ...base, semaforoCeiling: 'warn' }) === 'warn');
  assert('semáforo: el techo no tapa un control que no corrió', semaforoTierOf({ ...base, status: 'error', semaforoCeiling: 'warn' }) === 'error');
  assert('semáforo: el techo no pinta de amarillo lo que está bien', semaforoTierOf({ ...base, unitsWithDiff: 0, semaforoCeiling: 'warn' }) === 'ok');
}

// ── Auditoría del 24/12/2026: lo que daba verde o decía otra cosa (PQA-1 a 14) ──

{
  // PQA-1. Neto 1000 → 1000 y sueldo 1200 → 2000: un descuento tapa el aumento.
  const T01 = {
    ...NETOS_TABLAS,
    conceptos: [...NETOS_TABLAS.conceptos,
      { ID_CONCEPTO: '5845', NOMBRE_LARGO: 'SAC', N_ACUMULADO: 'IMP_SAC' },
      { ID_CONCEPTO: '1300', NOMBRE_LARGO: 'VACACIONES', N_ACUMULADO: 'IMP_VAC' },
      { ID_CONCEPTO: '5010', NOMBRE_LARGO: 'GANANCIAS', N_ACUMULADO: 'IMP_IG' }],
    normas: ['1000', '1500', '1100', '5845', '1300'].map(id => ({ ID_CONCEPTO: id, SALIDA_TOTAL: '10', ID_TOTAL: '' })),
  };
  T01.rl_columnas = [...new Set(T01.conceptos.map(c => c.N_ACUMULADO).filter(Boolean))].map(columna => ({ tabla: 'RL', columna }));
  const armar = (l, period, porMes) => Object.entries(porMes).flatMap(([k, cols]) => Object.entries(cols).map(([c, v]) => mes(l, mesDe(period, Number(k)), c, v)));
  const mesDe = (period, k) => { const [a, m] = period.split('-').map(Number); const t = a * 12 + m - 1 + k; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`; };
  const igual = (sueldo) => ({ [-3]: { IMP_SUELDO: sueldo }, [-2]: { IMP_SUELDO: sueldo } });
  const neto83 = (b) => Math.round(b * 83) / 100;

  const r = correr(runM4pNetos, { ...T01, acumulado_largo: [
    ...armar('1', '2026-11', { ...igual(1200), [-1]: { IMP_SUELDO: 1200, IMP_NETO: 1000 }, 0: { IMP_SUELDO: 2000, IMP_NETO: 1000 } }),
    // 2: se tomó vacaciones: el sueldo baja y las vacaciones lo reemplazan. No cambió nada.
    ...armar('2', '2026-11', { ...igual(1000), [-1]: { IMP_SUELDO: 1000, IMP_NETO: 830 }, 0: { IMP_SUELDO: 600, IMP_VAC: 400, IMP_NETO: 830 } }),
    // 3: todo igual.
    ...armar('3', '2026-11', { ...igual(1000), [-1]: { IMP_SUELDO: 1000, IMP_NETO: 830 }, 0: { IMP_SUELDO: 1000, IMP_NETO: 830 } }),
  ] }, { period: '2026-11' });
  const f = porLegajo(r);
  assert('PQA-1: los haberes habituales suben más que el umbral y el neto no se mueve: sale para revisar y dice por qué',
    f['1'].alerta && f['1'].marcaPorHaberes && f['1'].varPct === 0 && cerca(f['1'].varHhPct, 66.67) && f['1'].obs.startsWith('Los haberes habituales varían'), f['1']);
  assert('PQA-1: a quien cambió sueldo por vacaciones no lo marcan sus haberes', !f['2'].marcaPorHaberes, f['2']);
  assert('PQA-1: sin cambios no se marca', !f['3'].alerta && !f['3'].marcaPorHaberes);

  // Un mes de SAC sano, con el umbral de 10 %: el sueldo no cambió y al SAC le descontaron el 17 % (y a 5, Ganancias).
  const dic = correr(runM4pNetos, { ...T01, acumulado_largo: [
    ...armar('4', '2026-12', { ...igual(1000), [-1]: { IMP_SUELDO: 1000, IMP_NETO: 830 }, 0: { IMP_SUELDO: 1000, IMP_SAC: 500, IMP_NETO: neto83(1500) } }),
    ...armar('5', '2026-12', { ...igual(4000), [-1]: { IMP_SUELDO: 4000, IMP_IG: 100, IMP_NETO: 3220 }, 0: { IMP_SUELDO: 4000, IMP_SAC: 2000, IMP_IG: 700, IMP_NETO: 4280 } }),
    // 6: además del SAC le bajaron el sueldo a la mitad: se marca igual.
    ...armar('6', '2026-12', { ...igual(1000), [-1]: { IMP_SUELDO: 1000, IMP_NETO: 830 }, 0: { IMP_SUELDO: 500, IMP_SAC: 500, IMP_NETO: neto83(1000) } }),
    // 7: además del SAC le aparecieron 300 de un descuento nuevo: los aportes del SAC no lo explican.
    ...armar('7', '2026-12', { ...igual(1000), [-1]: { IMP_SUELDO: 1000, IMP_NETO: 830 }, 0: { IMP_SUELDO: 1000, IMP_SAC: 500, IMP_NETO: neto83(1500) - 300 } }),
  ] }, { period: '2026-12' });
  const d = porLegajo(dic);
  assert('PQA-1: en un mes de SAC sano no se marca a nadie, con el umbral de 10 %', !d['4'].alerta && d['4'].varHabPct === 0 && !d['5'].alerta && d['5'].varHabPct === 0, { 4: d['4'], 5: d['5'] });
  assert('PQA-1: lo que se estimó de descuentos del SAC se dice en "Sacado del mes"', d['4'].cualesAct.includes('aportes de eso, estimados: 85,00'), d['4'].cualesAct);
  assert('PQA-1: sin las columnas de aportes en el paquete se estima el 17 %, y se dice en el legajo y en las notas',
    d['4'].obs.includes('85,00 de aportes (estimados: el paquete no trae') && dic.notas.some(n => n.includes('no trae jubilación, ley 19.032, obra social')), { o: d['4'].obs, n: dic.notas });
  assert('PQA-1: con SAC y el sueldo a la mitad se marca igual', d['6'].alerta, d['6']);
  assert('PQA-1: con SAC y un descuento que los aportes no explican se marca igual', d['7'].alerta && cerca(d['7'].varHabPct, -36.144578), d['7']);

  // El mes siguiente al SAC: el que trae los descuentos de más es el mes anterior.
  const ene = porLegajo(correr(runM4pNetos, { ...T01, acumulado_largo:
    armar('4', '2027-01', { ...igual(1000), [-1]: { IMP_SUELDO: 1000, IMP_SAC: 500, IMP_NETO: neto83(1500) }, 0: { IMP_SUELDO: 1000, IMP_NETO: 830 } }) }, { period: '2027-01' }));
  assert('PQA-1: el mes siguiente al SAC tampoco se marca', !ene['4'].alerta && ene['4'].varHabPct === 0, ene['4']);
  assert('PQA-1: la nota del control dice que también marcan los haberes habituales', r.notas.some(n => n.startsWith('Se marca si') && n.includes('si los haberes habituales varían')), r.notas[0]);
}

const CTO_NETO = [{ ID_CONCEPTO: '9000', NOMBRE_LARGO: 'LIQUIDO', N_ACUMULADO: 'IMP_NETO' }];
{
  // PQA-2. El CBU cambió después del mes: vale la fila con la que se pagó noviembre.
  const cbuA = armarCbu('0070123', '4567890123456'), cbuB = armarCbu('0170123', '4567890123456');
  const dato = (l, ini, fin, CBU) => ({ ID_EMPLEADO: l, ID_DATO_PAGO: '1', FEC_INICIO: ini, FEC_FIN: fin, ID_FORMA_PAGO: '1', CBU, ID_BANCO: CBU.slice(0, 3) });
  const tablas = {
    conceptos: CTO_NETO, formas_pago: [{ ID_FORMA_PAGO: '1', N_FORMA_PAGO: 'Transferencia' }],
    acumulado_largo: ['1', '2', '3'].map(l => mes(l, '2026-11', 'IMP_NETO', 1000)),
    datos_pago: [
      dato('1', '2020-01-01', '2026-12-04', cbuA), dato('1', '2026-12-05', '', cbuB),
      dato('2', '2020-01-01', '4000-01-01', cbuA),
      dato('3', '2020-01-01', '2026-11-10', cbuA),
    ],
  };
  const f = porLegajo(correr(runM4pBancarios, tablas));
  assert('PQA-2: el CBU cambiado el mes siguiente no deja al legajo "sin dato de pago"', !f['1']?.alerta, f['1']);
  assert('PQA-2: una fecha de fin lejana (4000) es una fila vigente', !f['2']?.alerta, f['2']);
  assert('PQA-2: la fila que terminó durante el mes, sin otra que la siga, sigue saliendo', f['3']?.alerta, f['3']);
}
{
  // PQA-3. El mismo número en dos sociedades en el mismo pago: se avisa, no sale verde, no se cambia la suma.
  const tablas = {
    conceptos: [...CTO_NETO, { ID_CONCEPTO: '8900', NOMBRE_LARGO: 'TOTAL HABERES', N_ACUMULADO: 'TOT_HAB' }],
    totales: [{ ID_TOTAL: '1', N_TOTAL: 'Haberes' }], normas: [{ ID_CONCEPTO: '8900', SALIDA_TOTAL: '', ID_TOTAL: '1' }],
    hist_empresas: hist(['1', '2']),
    acumulado_largo: [
      mes('1', '2026-11', 'IMP_NETO', -500, { sociedad: 'S1' }), mes('1', '2026-11', 'TOT_HAB', 1000, { sociedad: 'S1' }),
      mes('1', '2026-11', 'IMP_NETO', 900, { sociedad: 'S2' }), mes('1', '2026-11', 'TOT_HAB', 1000, { sociedad: 'S2' }),
      mes('2', '2026-11', 'IMP_NETO', 900, { sociedad: 'S1' }), mes('2', '2026-11', 'TOT_HAB', 1000, { sociedad: 'S1' }),
    ],
  };
  const r = correr(runM4pNetosImposibles, tablas), s = summarizeM4pNetosImposibles(r);
  assert('PQA-3: nombra al legajo con pagos de dos sociedades y dice que no se pudo confirmar quién es',
    r.variasSociedades?.length === 1 && r.variasSociedades[0].legajo === '1' && s.insights.some(i => i.type === 'warning' && i.label.includes('1 (sociedades S1 y S2)') && i.label.includes('No se pudo confirmar')), s.insights);
  assert('PQA-3: con ese aviso no sale verde, y la cuenta de legajos no cambia', semaforoTierOf(s) === 'warn' && s.unitsWithDiff === 0 && s.unitsTotal === 2, s);
  const cont = { innerHTML: '', insertAdjacentHTML(_p, h) { this.innerHTML += h; }, appendChild(x) { this.innerHTML += x.innerHTML || ''; } };
  const antesDoc = globalThis.document;
  globalThis.document = { ...antesDoc, createElement: () => ({ innerHTML: '', className: '', classList: { add() {} }, appendChild() {}, querySelector: () => null, querySelectorAll: () => [] }) };
  try { renderM4pNetosImposiblesResults(r, cont); } finally { globalThis.document = antesDoc; }
  assert('PQA-3: el panel tampoco dice "nada para revisar"', !cont.innerHTML.includes('nada para revisar') && cont.innerHTML.includes('más de una sociedad'), cont.innerHTML.slice(0, 400));
  const una = correr(runM4pNetosImposibles, { ...tablas, acumulado_largo: tablas.acumulado_largo.filter(x => x.sociedad === 'S1' && x.legajo === '2') });
  assert('PQA-3: con una sola sociedad por legajo no hay aviso y sigue verde', !una.variasSociedades && semaforoTierOf(summarizeM4pNetosImposibles(una)) === 'ok');
  assert('PQA-3: una corrida guardada antes de este campo se resume igual', semaforoTierOf(summarizeM4pNetosImposibles({ ...una, variasSociedades: undefined, pisoAmarillo: undefined })) === 'ok');
}
{
  // PQA-8. Baja y reingreso en el mismo mes: sigue en la empresa.
  const fase = (l, alta, baja = '') => ({ ID_EMPLEADO: l, FEC_ALTA_EMPLEADO: alta, FEC_BAJA: baja });
  const acum = [];
  for (const m of MESES_01) acum.push(mes('1', m, 'IMP_SUELDO', 1000), mes('2', m, 'IMP_SUELDO', 1000));
  acum.push(mes('1', '2026-10', 'IMP_NETO', 1000), mes('1', '2026-11', 'IMP_NETO', 5000), mes('2', '2026-10', 'IMP_NETO', 1000), mes('2', '2026-11', 'IMP_NETO', 5000));
  const fases_alta = [fase('1', '2020-01-01', '2026-11-10'), fase('1', '2026-11-11'), fase('2', '2020-01-01', '2026-11-10')];
  const f = porLegajo(correr(runM4pNetos, { ...NETOS_TABLAS, acumulado_largo: acum, fases_alta }));
  assert('PQA-8: quien egresó y reingresó en el mes entra en la comparación de netos, y se dice que tuvo una baja',
    !f['1'].baja && f['1'].alerta && f['1'].obs.includes('volvió a ingresar'), f['1']);
  assert('PQA-8: quien egresó y no volvió sigue afuera', f['2'].baja === true, f['2']);
  // La final en conceptos no habituales no marca, pero la baja con reingreso queda a la vista y no cambia el color.
  const conFinal = [...acum.filter(x => !(x.legajo === '1' && x.columna === 'IMP_NETO' && x.fec_pago.startsWith('2026-11'))),
    mes('1', '2026-11', 'IMP_NETO', 2410), mes('1', '2026-11', 'IMP_BONO', 1410)];
  const T8 = { ...NETOS_TABLAS, acumulado_largo: conFinal, fases_alta };
  T8.conceptos = [...T8.conceptos, { ID_CONCEPTO: '1430', NOMBRE_LARGO: 'VACACIONES NO GOZADAS', N_ACUMULADO: 'IMP_BONO' }];
  T8.normas = [...T8.normas, { ID_CONCEPTO: '1430', SALIDA_TOTAL: '10', ID_TOTAL: '' }];
  T8.rl_columnas = [...new Set(T8.conceptos.map(c => c.N_ACUMULADO).filter(Boolean))].map(columna => ({ tabla: 'RL', columna }));
  const rf = correr(runM4pNetos, T8), sf = summarizeM4pNetos(rf), f1 = porLegajo(rf)['1'];
  assert('PQA-8: el reingresado cuya final son conceptos no habituales no se marca, y el aviso lo nombra',
    !f1.alerta && f1.aviso && f1.varPct === 141 && rf.reingresos.join() === '1' && sf.insights.some(i => i.type === 'warning' && i.label.startsWith('1 legajo con baja y reingreso en el mes: 1.')), { f1, i: sf.insights });
  assert('PQA-8: ese aviso no cambia el color', semaforoTierOf(sf) === 'ok' && sf.unitsWithDiff === 0, sf);
  const dot = (period, extra) => correr(runM4pDotacion, { acumulado_largo: [...acum, mes('1', '2026-12', 'IMP_NETO', 1000)], hist_empresas: hist(['1', '2']), fases_alta }, { period, ...extra });
  const d12 = dot('2026-12');
  assert('PQA-8: en Dotación del mes siguiente no aparece como liquidación final tardía y la cuenta cierra',
    !d12.filas.some(x => x.legajo === '1' && x.alerta) && d12.cuenta.cuadra && d12.cuenta.bajasAnt === 1, { c: d12.cuenta, f: d12.filas });
  assert('PQA-8: en Dotación del mes no cuenta como baja', dot('2026-11').cuenta.bajasMes === 1, dot('2026-11').cuenta);
}
{
  // PQA-9 y PQA-10. Sobregiros.
  const conceptos = [...CTO_NETO, { ID_CONCEPTO: '8508', NOMBRE_LARGO: 'AJUSTE NETO NEGATIVO', N_ACUMULADO: 'SOB' }, { ID_CONCEPTO: '8505', NOMBRE_LARGO: 'RECUPERO NETO NEGATIVO', N_ACUMULADO: 'REC' }];
  const meses14 = ['2025-10', '2025-11', '2025-12', ...Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, '0')}`)];
  const base = ['1', '2', '3'].flatMap(l => meses14.map(m => mes(l, m, 'IMP_NETO', 100)));
  const acum = [...base,
    mes('1', '2025-10', 'SOB', 1200), mes('1', '2026-02', 'REC', 300), mes('1', '2026-03', 'REC', 300),   // debe 600
    mes('2', '2025-10', 'SOB', 600), mes('2', '2026-02', 'REC', 600),                                      // cierra
    mes('3', '2026-11', 'SOB', 500), mes('3', '2026-12', 'REC', 500),                                      // el recupero es del mes que viene
  ];
  const corre = (extra = {}) => correr(runM4pSobregiros, { conceptos, acumulado_largo: acum, ...extra });
  for (const [cual, r] of [['con lo que trae el acumulado', corre()],
    ['con la historia completa', corre({ sobregiros_historia: acum.filter(x => x.columna !== 'IMP_NETO').map(x => ({ ...x, sociedad: 'S1', importe: x.valor })) })]]) {
    const f = porLegajo(r);
    assert(`PQA-9 (${cual}): el sobregiro viejo a medio recuperar sale como deuda, por lo que falta`,
      f['1']?.saldo === 600 && f['1'].sobregiros === 1200 && f['1'].recuperos === 600 && f['1'].obs.startsWith('Queda deuda') && !f['1'].obs.includes('favor del empleado'), f['1']);
    assert(`PQA-9 (${cual}): el que cierra en plazo no sale`, !f['2'], f['2']);
    assert(`PQA-10 (${cual}): un recupero posterior al mes controlado no tapa el sobregiro del mes`, f['3']?.saldo === 500, f['3']);
  }
}
{
  // PQA-12. Tablas que siempre tienen datos y llegaron con el encabezado solo.
  const tablas = { ...NETOS_TABLAS, acumulado_largo: MESES_01.flatMap(m => [mes('1', m, 'IMP_SUELDO', 1000), mes('1', m, 'IMP_NETO', 830)]), fases_alta: [] };
  const e = evaluarNecesidades('m4p_netos', { tablas }, armarPaquete(tablas), '2026-11');
  assert('PQA-12: altas y bajas vacías valen como si no hubieran venido: listo con menos, y dice qué no mira', e.estado === 'listo_con_menos' && e.sinMirar[0].includes('altas'), e);
  const r = correr(runM4pNetos, tablas);
  assert('PQA-12: al correr no dice "0 egresos" sin avisar que no los puede reconocer', r.notas.some(n => n.includes('no trae fases_alta')), r.notas);
  const sinCat = { ...tablas, conceptos: [] };
  const e2 = evaluarNecesidades('m4p_netos', { tablas: sinCat }, armarPaquete(sinCat), '2026-11');
  assert('PQA-12: una tabla obligatoria vacía no deja correr, y dice que vino vacía', e2.estado === 'no_puede' && e2.pedirDeNuevo && e2.motivos[0].includes('conceptos vino vacía'), e2);

  const venc = (hist_contratos, fases_alta) => correr(runM4pVencimientos, { acumulado_largo: [mes('1', '2026-11', 'IMP_NETO', 1000)], hist_contratos, ...(fases_alta ? { fases_alta } : {}) });
  const alta = [{ ID_EMPLEADO: '1', FEC_ALTA_EMPLEADO: '2020-01-01', FEC_BAJA: '' }];
  const cto = [{ ID_EMPLEADO: '1', FEC_INI_CONTRATO: '2020-01-01', FEC_FIN_CONTRATO: '', FEC_FIN_PER_PRUEBA: '' }];
  const tier = (x) => semaforoTierOf(summarizeM4pVencimientos(x));
  assert('PQA-12: Vencimientos sin un solo contrato corre con las altas, pero no sale verde y lo dice',
    tier(venc([], alta)) === 'warn' && summarizeM4pVencimientos(venc([], alta)).insights.some(i => i.type === 'warning' && i.label.includes('contratos vino sin filas')), summarizeM4pVencimientos(venc([], alta)));
  assert('PQA-12: sin contratos y sin altas no miró a nadie: «Sin controlar»', tier(venc([], [])) === 'unchecked' && tier(venc([])) === 'unchecked', summarizeM4pVencimientos(venc([], [])));
  assert('PQA-12: con contratos y altas, sin vencimientos, sigue verde', tier(venc(cto, alta)) === 'ok');
}
{
  // PQA-1, segunda vuelta. Lo que se le devuelve al neto habitual es lo que se comprueba en el legajo: un descuento
  // nuevo no se tapa con el premio, el bono o el SAC del mes. Los importes son los del auditor (netos.mjs).
  const cto = [['9000', 'NETO', 'NETO'], ['1000', 'SUELDO BASICO', 'SUELDO'], ['5845', 'SAC', 'SAC'], ['1400', 'GRATIFICACION NO REMUNERATIVA', 'BONONR'], ['1410', 'PREMIO ANUAL', 'PREMIO'],
    ['6005', 'JUBILACION', 'JUB'], ['6018', 'LEY 19032', 'LEY'], ['6041', 'OBRA SOCIAL', 'OS'], ['5010', 'GANANCIAS', 'IG'], ['7100', 'EMBARGO', 'EMB'], ['7018', 'CUOTA SINDICAL', 'SIND'], ['7019', 'PRESTAMO CUOTA SINDICATO', 'PSIND']]
    .map(([ID_CONCEPTO, NOMBRE_LARGO, N_ACUMULADO]) => ({ ID_CONCEPTO, NOMBRE_LARGO, N_ACUMULADO }));
  const hab = ['1000', '5845', '1400', '1410'], des = ['6005', '6018', '6041', '5010', '7100', '7018', '7019'];
  const T1 = { conceptos: cto, rl_columnas: cto.map(c => ({ tabla: 'RL', columna: c.N_ACUMULADO })), totales: [{ ID_TOTAL: '1', N_TOTAL: 'Haberes' }, { ID_TOTAL: '2', N_TOTAL: 'Descuentos' }],
    normas: [...hab.map(id => ({ ID_CONCEPTO: id, SALIDA_TOTAL: '10', ID_TOTAL: '' })), ...des.map(id => ({ ID_CONCEPTO: id, SALIDA_TOTAL: '01', ID_TOTAL: '' }))] };
  // El recibo: 17 % sobre lo remunerativo (con tope, y la mitad del tope para el SAC), salvo quien no aporta.
  const recibo = ({ sueldo = 1000, premio = 0, sac = 0, bononr = 0, ig = 0, emb = 0, sind = 0, psind = 0, aporta = true, tope = Infinity }) => {
    const ap = aporta ? (Math.min(sueldo + premio, tope) + Math.min(sac, tope / 2)) * 0.17 : 0;
    return { SUELDO: sueldo, PREMIO: premio, SAC: sac, BONONR: bononr, IG: ig, EMB: emb, SIND: sind, PSIND: psind, JUB: ap * 11 / 17, LEY: ap * 3 / 17, OS: ap * 3 / 17,
      NETO: Math.round((sueldo + premio + sac + bononr - ap - ig - emb - sind - psind) * 100) / 100 };
  };
  const MESES = ['2026-08', '2026-09', '2026-10', '2026-11', '2026-12'];
  const emp = (l, deSiempre, delMes, delAnterior = {}) => MESES.flatMap(m => Object.entries(recibo({ ...deSiempre, ...(m === '2026-12' ? delMes : m === '2026-11' ? delAnterior : {}) }))
    .filter(([, v]) => v).map(([c, v]) => mes(l, m, c, v)));
  const acum = [
    // Marcan: hay un descuento de verdad.
    ...emp('1', {}, { premio: 100, ig: 300 }), ...emp('2', {}, { bononr: 1000, emb: 120 }), ...emp('3', { aporta: false }, { sac: 500, emb: 150 }),
    ...emp('4', { sueldo: 10000, tope: 4000 }, { sac: 5000, emb: 1100 }), ...emp('5', { aporta: false, emb: 120 }, { emb: 0 }, { sac: 500 }),
    // No marcan: el mes trae SAC o un bono, y nada más.
    ...emp('6', {}, { sac: 500 }), ...emp('7', { sueldo: 4000, ig: 100 }, { sac: 2000, ig: 700 }), ...emp('8', { sueldo: 10000, tope: 4000 }, { sac: 5000 }),
    ...emp('9', {}, { bononr: 1000 }), ...emp('10', { aporta: false }, { sac: 500 }), ...emp('11', {}, {}, { sac: 500 }),
    // El sindicato: la cuota que sube con el bono se comprueba; el préstamo es un descuento nuevo.
    ...emp('12', { sind: 25 }, { bononr: 5000, sind: 150 }), ...emp('13', { sind: 25 }, { bononr: 5000, psind: 125 }),
    // Un descuento que cambia en el otro mes no se tapa con lo que se devuelve del SAC.
    ...emp('14', { sueldo: 4000, ig: 100 }, { emb: 600 }, { sac: 2000, ig: 700 }), ...emp('15', { sueldo: 4000, ig: 100 }, { sac: 2000, ig: 700 }, { emb: 600 }),
  ];
  const r = correr(runM4pNetos, { ...T1, acumulado_largo: acum }, { period: '2026-12' }), f = porLegajo(r);
  const caso = (l) => ({ alerta: f[l].alerta, hab: [f[l].habAnt, f[l].habAct], v: f[l].varHabPct, c: f[l].cualesAct, o: f[l].obs });
  for (const [l, que, habAct] of [['1', 'premio de 100 con Ganancias 300 más alta', 565], ['2', 'bono no remunerativo con un embargo nuevo', 710], ['3', 'pasante sin aportes con SAC y un embargo nuevo', 850], ['4', 'topeado con SAC y un embargo nuevo', 8220]]) {
    assert(`PQA-1: ${que}: se marca, el descuento nuevo no queda tapado`, f[l].alerta && f[l].habAct === habAct, caso(l));
  }
  assert('PQA-1: sin aportes, SAC el mes anterior y un embargo que terminó: se marca', f['5'].alerta && f['5'].habAnt === 880 && f['5'].habAct === 1000, caso('5'));
  for (const [l, que] of [['6', 'SAC'], ['7', 'SAC que paga Ganancias'], ['8', 'topeado con SAC'], ['9', 'bono no remunerativo'], ['10', 'pasante con SAC'], ['11', 'SAC el mes anterior'], ['12', 'cuota sindical que sube con el bono']]) {
    assert(`PQA-1: ${que}, sin otro cambio: no se marca y el neto habitual queda igual`, !f[l].alerta && f[l].varHabPct === 0, caso(l));
  }
  assert('PQA-1: el embargo que empieza el mes siguiente al SAC, o que termina el mes del SAC, se marca',
    f['14'].alerta && f['14'].habAnt === 3220 && f['14'].habAct === 2620 && f['15'].alerta && f['15'].habAnt === 2620 && f['15'].habAct === 3220, [caso('14'), caso('15')]);
  assert('PQA-1: un préstamo del sindicato no es un aporte: se marca', f['13'].alerta && f['13'].cualesAct === 'BONONR 5.000,00', caso('13'));
  assert('PQA-1: el legajo dice cuánto se devolvió y por qué, separado en aportes y Ganancias',
    f['7'].cualesAct === 'SAC 2.000,00, aportes de eso: 340,00, Ganancias de eso: 600,00' && f['7'].obs.includes('se le devolvieron 940,00 de lo que descontaron los 2.000,00 no habituales: 340,00 de aportes (lo que subieron en su recibo por eso) y 600,00 de Ganancias'), caso('7'));
  assert('PQA-1: Ganancias se devuelve hasta el 35 % de lo no habitual, y dice que el resto cuenta',
    f['1'].cualesAct.includes('Ganancias de eso: 35,00') && f['1'].obs.includes('Ganancias del mes tiene 265,00 más de lo que explica eso'), caso('1'));
  assert('PQA-1: con las columnas de aportes no se estima nada', !r.notas.some(n => n.includes('no se pueden comprobar')) && !r.filas.some(x => /estimados/.test(x.obs + x.cualesAct)), r.notas);
  // El mes anterior se cobró en otra empresa: sus aportes no están, así que se estima y se dice.
  const enB = (l, ...tramos) => tramos.map(([FEC_INICIO, FEC_FIN, ID_EMPRESA]) => ({ ID_EMPLEADO: l, FEC_INICIO, FEC_FIN, ID_EMPRESA }));
  const vuelta = porLegajo(correr(runM4pNetos, { ...T1, acumulado_largo: acum.filter(x => ['6', '10'].includes(x.legajo)),
    hist_empresas: [...enB('10', ['2020-01-01', '', 'B']), ...enB('6', ['2020-01-01', '2026-10-31', 'B'], ['2026-11-01', '2026-11-30', 'A'], ['2026-12-01', '', 'B'])] }, { period: '2026-12', empresas: ['B'] }))['6'];
  assert('PQA-1: con el mes anterior en otra empresa los aportes se estiman, y dice por qué',
    !vuelta.alerta && vuelta.varHabPct === 0 && vuelta.obs.includes('85,00 de aportes (estimados: el mes anterior se cobró en otra empresa)'), vuelta);

  const bandas = (res) => columnasDe(res).filter(c => c.key.startsWith('hh') || c.key === 'varHhPct').map(c => c.band);
  assert('PQA-1: la planilla dice "Haberes habituales"; en una corrida vieja, donde no marcaban, "(contexto)"',
    bandas(r).every(b => b === 'Haberes habituales') && bandas({ ...r, haberesMarcan: undefined }).every(b => b === 'Haberes habituales (contexto)') && bandas(r).length === 3, bandas(r));
  assert('parámetros: la ayuda del umbral dice que también marcan los haberes habituales', PARAM_DEFS.umbral_neto_pct.ayuda.includes('haberes habituales'));
  assert('parámetros: los conceptos del total de aportes declaran que también los usa la variación de netos', ['jub', 'ley', 'os'].every(k => PARAM_DEFS[`concepto_total_${k}`].controles.includes('m4p_netos')));
}
{
  // Dotación: quien reingresó en el mes y no cobró no "se fue a otra empresa", aunque Meta4 le haya cerrado la fila.
  const fase = (l, alta, baja = '') => ({ ID_EMPLEADO: l, FEC_ALTA_EMPLEADO: alta, FEC_BAJA: baja });
  const fEmp = (l, FEC_INICIO, FEC_FIN, ID_EMPRESA) => ({ ID_EMPLEADO: l, FEC_INICIO, FEC_FIN, ID_EMPRESA });
  const pago = (l, m, v = 1000) => mes(l, m, 'IMP_NETO', v);
  const tablas = {
    acumulado_largo: [...['1', '2', '3', '4', '5'].map(l => pago(l, '2026-10')), pago('1', '2026-11'), pago('4', '2026-11'), pago('5', '2026-11')],
    fases_alta: [fase('1', '2020-01-01'), fase('2', '2020-01-01', '2026-11-10'), fase('2', '2026-11-11'), fase('3', '2020-01-01', '2026-10-15'), fase('3', '2026-10-20'), fase('4', '2020-01-01'),
      fase('5', '2020-01-01', '2026-11-15'), fase('5', '2026-11-16')],
    hist_empresas: [fEmp('1', '2020-01-01', '', 'A'), fEmp('2', '2020-01-01', '2026-11-10', 'A'), fEmp('2', '2026-11-11', '', 'A'), fEmp('3', '2020-01-01', '2026-10-15', 'A'), fEmp('3', '2026-10-20', '', 'A'),
      fEmp('4', '2020-01-01', '2026-10-31', 'A'), fEmp('4', '2026-11-01', '', 'B'), fEmp('5', '2020-01-01', '2026-11-15', 'A'), fEmp('5', '2026-11-16', '', 'B')],
  };
  for (const empresas of [[], ['A']]) {
    const r = correr(runM4pDotacion, tablas, { empresas }), f = porLegajo(r), con = empresas.length ? 'con corte por empresa' : 'sin corte';
    assert(`07 (${con}): baja y reingreso en el mes sin liquidar no es un pase ni queda "explicado"`,
      f['2'].alerta && f['2'].sugerencia === null && f['2'].obs === 'Tuvo una baja en el mes, volvió a ingresar y no se liquidó este mes' && !r.cuenta.cuadra, f['2']);
    assert(`07 (${con}): si la baja y el reingreso fueron el mes anterior, tampoco`,
      f['3'].alerta && f['3'].sugerencia === null && f['3'].obs === 'Tuvo una baja el mes anterior, volvió a ingresar y no se liquidó este mes', f['3']);
    if (empresas.length) {
      assert('07: un pase de verdad a otra empresa sigue saliendo como pase, probablemente explicado', f['4'].sugerencia === 'explicado' && f['4'].obs.includes('pase a otra empresa') && r.cuenta.pasesOut === 2, { f: f['4'], c: r.cuenta });
      assert('07: el pase hecho con baja y alta, si cobró en la otra empresa, también', f['5'].sugerencia === 'explicado', f['5']);
    }
  }
}
{
  // PQA-3, segunda vuelta. Un pase de una sociedad a otra a mitad de mes no deja todo en amarillo.
  const fEmp = (FEC_INICIO, FEC_FIN, ID_EMPRESA, ID_SOCIEDAD) => ({ ID_EMPLEADO: '1', FEC_INICIO, FEC_FIN, ID_EMPRESA, ID_SOCIEDAD });
  const neto = (v, sociedad) => mes('1', '2026-11', 'IMP_NETO', v, { sociedad });
  const varias = (hist_empresas) => armarPaquete({ conceptos: CTO_NETO, hist_empresas, acumulado_largo: [neto(400, 'S1'), neto(500, 'S2')] }).legajosEnVariasSociedades('2026-11').length;
  const s1 = (fin) => fEmp('2020-01-01', fin, 'A', 'S1');
  assert('PQA-3: la historia muestra que pasó de una sociedad a la otra: no se avisa', varias([s1('2026-11-15'), fEmp('2026-11-16', '', 'B', 'S2')]) === 0);
  assert('PQA-3: si una fila termina el mismo día en que empieza la otra, tampoco', varias([s1('2026-11-16'), fEmp('2026-11-16', '', 'B', 'S2')]) === 0);
  assert('PQA-3: si las sociedades se superponen, se avisa', varias([s1('2026-11-20'), fEmp('2026-11-16', '', 'B', 'S2')]) === 1 && varias([s1(''), fEmp('2021-01-01', '', 'B', 'S2')]) === 1);
  assert('PQA-3: sin historia, sin la de una de las dos o sin la sociedad en la historia, se avisa',
    varias([]) === 1 && varias([s1('2026-11-15')]) === 1 && varias([s1('2026-11-15'), fEmp('2026-11-16', '', 'B', '')]) === 1);
}
{
  // PQA-13. Días descontados de signo contrario en otra paga: se avisa, no se decide.
  const conceptos = [{ ID_CONCEPTO: '3550', NOMBRE_LARGO: 'DIAS VACACIONES', N_ACUMULADO: 'CANT_VACP' }, { ID_CONCEPTO: '450', NOMBRE_LARGO: 'DIAS DESC VACACIONES', N_ACUMULADO: 'CANT_VACD' }];
  const v = (l, dia, col, valor) => fila(l, `2026-11-${dia}`, '2026-11-01', col, valor, { tp_pago: '1' });
  const base = ['1', '2', '3'].map(l => fila(l, '2026-10-28', '2026-10-01', 'IMP_SUELDO', 1000, { tp_pago: '1' }));
  const corre = (filas) => correr(runM4pVacaciones, { conceptos, acumulado_largo: [...base, ...filas] });
  const anulada = corre([v('1', '28', 'CANT_VACP', 14), v('1', '28', 'CANT_VACD', -7), v('1', '20', 'CANT_VACD', 7)]);
  const s = summarizeM4pVacaciones(anulada), f1 = porLegajo(anulada)['1'];
  assert('PQA-13: días descontados y devueltos que hoy cierran no salen en verde: aviso con el saldo que darían con signo',
    !f1.alerta && f1.aviso && f1.obs.includes('no se pudo confirmar') && f1.obs.includes('el saldo 14') && semaforoTierOf(s) === 'warn' && s.unitsWithDiff === 0, { f1, h: s.headline });
  const corregida = porLegajo(corre([v('2', '28', 'CANT_VACP', 14), v('2', '28', 'CANT_VACD', -14), v('2', '20', 'CANT_VACD', -7), v('2', '21', 'CANT_VACD', 7)]))['2'];
  assert('PQA-13: si con signo cierra, sigue marcado con la sugerencia "probablemente explicado"', corregida.alerta && corregida.saldo === -14 && corregida.sugerencia === 'explicado' && corregida.obs.includes('el saldo 0'), corregida);
  const normal = corre([v('3', '28', 'CANT_VACP', 14), v('3', '28', 'CANT_VACD', -7), v('3', '20', 'CANT_VACD', -7)]);
  assert('PQA-13: con un solo signo no cambia nada', semaforoTierOf(summarizeM4pVacaciones(normal)) === 'ok' && !porLegajo(normal)['3'].aviso);
}
{
  // D-192. El pago del anticipo trae los mismos días que la mensual, sin importe ni descuento.
  const conceptos = [['3550', 'DIAS VACACIONES', 'CANT_VACP'], ['450', 'DIAS DESC VACACIONES', 'CANT_VACD'], ['3553', 'VACACIONES', 'IMP_VAC'], ['4554', 'Lic. por Vacaciones Ad.', 'VAC_ADEL'], ['4213', 'Anticipo Vacaciones', 'ANT_VAC'], ['3999', 'Vacaciones no gozadas', 'VAC_NG'], ['8005', 'Descuento Anticipo Vacaciones', 'DTO_ANT']]
    .map(([ID_CONCEPTO, NOMBRE_LARGO, N_ACUMULADO]) => ({ ID_CONCEPTO, NOMBRE_LARGO, N_ACUMULADO }));
  const v = (l, dia, col, valor, m = '11', tp_pago = '1') => fila(l, `2026-${m}-${dia}`, `2026-${m}-01`, col, valor, { tp_pago });
  const mensual = (l, dias, desc, m) => [v(l, '25', 'CANT_VACP', dias, m), v(l, '25', 'IMP_VAC', dias * 1000, m), ...(desc ? [v(l, '25', 'CANT_VACD', desc, m)] : [])];
  const anticipo = (l, dia, dias, m, col = 'VAC_ADEL') => [v(l, dia, 'CANT_VACP', dias, m), v(l, dia, col, dias * 1000, m)];
  const r = correr(runM4pVacaciones, { conceptos, acumulado_largo: [
    ...Array.from({ length: 14 }, (_, i) => fila(String(i + 1), '2026-10-28', '2026-10-01', 'IMP_SUELDO', 1000, { tp_pago: '1' })),
    ...anticipo('1', '10', 14), ...mensual('1', 14, 14),
    ...anticipo('2', '10', 14), ...mensual('2', 14, 7),
    ...anticipo('3', '10', 7), ...mensual('3', 14, 14),
    ...anticipo('4', '10', 14),
    ...mensual('5', 14, 0), ...anticipo('5', '10', 14), v('5', '10', 'IMP_VAC', 14000),
    ...anticipo('6', '27', 14, '10', 'ANT_VAC'), ...mensual('6', 14, 14), ...anticipo('7', '27', 14, '10'), ...mensual('7', 7, 7),
    ...anticipo('8', '06', 14), ...anticipo('8', '27', 14), ...mensual('8', 14, 14),
    ...anticipo('9', '10', 14), v('9', '25', 'CANT_VACP', 14, '11', '3'), v('9', '25', 'IMP_VAC', 14000, '11', '3'),
    v('10', '25', 'CANT_VACP', 7, '10'), ...mensual('10', 7, 7),
    ...anticipo('11', '10', 14, '11', 'VAC_NG'), ...mensual('11', 14, 14),
    ...anticipo('12', '10', 14, '11', 'DTO_ANT'), ...mensual('12', 14, 14),
    ...anticipo('13', '05', 14), v('13', '08', 'CANT_VACP', -14), v('13', '08', 'VAC_ADEL', -14000), ...mensual('13', 14, 14),
    ...mensual('14', 14, 14), ...anticipo('14', '27', 14)] });
  const f = porLegajo(r);
  assert('D-192: los días repetidos en el pago del anticipo se cuentan una sola vez, y se dice', !f['1'].alerta && f['1'].pag === 14 && /4 legajos tienen los mismos días de vacaciones en el pago del anticipo/.test(r.notas.join()), r.notas);
  assert('D-192: el descuento que falta se sigue marcando', f['2'].alerta && f['2'].saldo === 7);
  assert('D-192: si los días no son los mismos, o ningún otro pago los descuenta, se marca', f['3'].saldo === 7 && f['4'].alerta && f['4'].saldo === 14, [f['3'], f['4']]);
  assert('D-192: el anticipo pagado el mes anterior también es el mismo día; si los días no coinciden, se marca', f['6'].saldo === 0 && f['7'].saldo === 14, [f['6'], f['7']]);
  assert('D-192: dos pagos con importe son dos pagos', f['5'].saldo === 28);
  assert('D-192: un descuento explica un solo anticipo: el segundo se marca', f['8'].alerta && f['8'].saldo === 14, f['8']);
  assert('D-192: si el otro pago los paga y no los descuenta, el anticipo se marca', f['9'].alerta && f['9'].saldo === 14, f['9']);
  assert('D-192: una mensual sin descontar no es un anticipo, ni lo es otro concepto de vacaciones, ni el que descuenta el anticipo', f['10'].saldo === 7 && f['11'].saldo === 14 && f['12'].saldo === 14, [f['10'], f['11'], f['12']]);
  assert('D-192: un anticipo anulado se compensa con su anulación', !f['13'].alerta && f['13'].saldo === 0, f['13']);
  assert('D-192: un anticipo pagado después del descuento es de otras vacaciones', f['14'].alerta && f['14'].saldo === 14, f['14']);
}
{
  // D-173. El feriado y la suspensión: se marca lo que varía sacándolos y también contándolos como habituales.
  const cto = [['9000', 'NETO', 'NETO'], ['1000', 'HORAS NORMALES', 'HORAS'], ['1206', 'FERIADO HORAS', 'FERIADO'], ['1694', 'SUSPENSIÓN', 'SUSP'], ['4461', 'FERIADO TRABAJADO', 'FERTRAB'], ['1207', 'FERIADO NO TRABAJADO', 'FERNOT'], ['4093', 'DESCUENTO SUSPENSIÓN', 'DTOSUSP']]
    .map(([ID_CONCEPTO, NOMBRE_LARGO, N_ACUMULADO]) => ({ ID_CONCEPTO, NOMBRE_LARGO, N_ACUMULADO }));
  const T = { conceptos: cto, rl_columnas: cto.map(c => ({ tabla: 'RL', columna: c.N_ACUMULADO })), totales: [{ ID_TOTAL: '1', N_TOTAL: 'Haberes' }],
    normas: cto.slice(1).map(c => ({ ID_CONCEPTO: c.ID_CONCEPTO, SALIDA_TOTAL: '1', ID_TOTAL: '' })) };
  const emp = (l, delMes) => ['2026-08', '2026-09', '2026-10', '2026-11'].flatMap(m => {
    const h = m === '2026-11' ? delMes : { HORAS: 1000 };
    return [...Object.entries(h), ['NETO', Object.values(h).reduce((a, b) => a + b, 0)]].map(([c, v]) => mes(l, m, c, v));
  });
  const r = correr(runM4pNetos, { ...T, acumulado_largo: [
    ...emp('1', { HORAS: 800, FERIADO: 200 }), ...emp('2', { HORAS: 700, SUSP: 300 }),
    ...emp('3', { HORAS: 1000, FERIADO: 150 }), ...emp('4', { HORAS: 600, FERIADO: 200 }),
    ...emp('5', { HORAS: 800, FERTRAB: 200 }), ...emp('6', { HORAS: 1150, DTOSUSP: -150 }), ...emp('7', { HORAS: 1300, DTOSUSP: -600, SUSP: 300 }),
    ...emp('8', { HORAS: 800, FERNOT: 200 }), ...emp('9', { HORAS: 600, FERNOT: 200 }),
  ] }), f = porLegajo(r);
  for (const [l, que, col] of [['1', 'feriado', 'FERIADO'], ['2', 'suspensión', 'SUSP']]) {
    assert(`D-173: ${que} que reemplaza horas: no se marca y el legajo dice por qué`, !f[l].alerta && f[l].habAct === 1000 && f[l].varHabPct === 0 && f[l].cualesAct === '' && f[l].obs.includes(`(${col}) se cuenta como habitual`), f[l]);
  }
  assert('D-173: feriado que se suma al sueldo entero: tampoco se marca, se sigue sacando', !f['3'].alerta && f['3'].habAct === 1000 && f['3'].cualesAct === 'FERIADO 150,00', f['3']);
  assert('D-173: si el feriado no alcanza a explicar la baja, se marca', f['4'].alerta && !f['4'].obs.includes('se cuenta como habitual'), f['4']);
  assert('D-173: el feriado trabajado no tapa una baja del sueldo', f['5'].alerta && f['5'].cualesAct.startsWith('FERTRAB 200,00'), f['5']);
  assert('D-173: el feriado NO trabajado es el que reemplaza horas: no se marca', !f['8'].alerta && f['8'].obs.includes('(FERNOT) se cuenta como habitual'), f['8']);
  assert('D-173: si el feriado no trabajado no alcanza a explicar la baja, se marca', f['9'].alerta, f['9']);
  assert('D-173: un descuento por suspensión sin su pago no tapa un aumento', f['6'].alerta && f['6'].cualesAct.startsWith('DTOSUSP -150,00'), f['6']);
  assert('D-173: el descuento y el pago de la suspensión se cuentan juntos', !f['7'].alerta && f['7'].habAct === 1000 && f['7'].obs.includes('(DTOSUSP, SUSP)'), f['7']);
  assert('D-173: la nota del control lo explica', r.notas.some(n => n.includes('Con el feriado y la suspensión se mira de las dos formas')), r.notas);
}
{
  // La planilla y el CSV del paquete: qué cuenta el TOTAL, qué no se suma y cómo se llaman las columnas repetidas.
  const { unidadDeFilas, encabezadosCsv, notaDeDiferencia, columnasFiscal } = await import('./js/controls/meta4PaqueteFiscal.js');
  const { rubroGridHtml } = await import('./js/ui/resultBlocks.js');
  const pie = (controlId, filas, columnas = columnasDe) => {
    const html = rubroGridHtml({ columns: columnas({ controlId, filas }), rows: filas, unitLabel: unidadDeFilas(filas) });
    return html.slice(html.indexOf('<tfoot>')).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  };
  assert('TOTAL: un legajo por fila son legajos', pie('m4p_netos_imposibles', [{ legajo: '1', neto: 10, haberes: 20 }, { legajo: '2', neto: 5, haberes: 7 }]) === 'TOTAL — 2 legajos 15,00 27,00');
  assert('TOTAL: un legajo en dos filas son casos, y no se suman acumuladores distintos', pie('m4p_negativos', [{ legajo: '1', valor: -10 }, { legajo: '1', valor: -16 }]) === 'TOTAL — 2 casos');
  assert('TOTAL: un aviso sin legajo no se cuenta como legajo', unidadDeFilas([{ legajo: '1' }, { legajo: '', quien: 'Paga del 2026-11-28' }]) === 'casos' && unidadDeFilas([{ legajo: '1' }]) === 'legajos');
  const plata = { liquidado: 100, esperado: 90, diferencia: 10 };
  assert('TOTAL: Contribuciones no suma dos veces la misma plata', pie('m4p_contribuciones', [{ legajo: '1', parte: 'Cambios', ...plata }, { legajo: '1', parte: 'Contra lo cargado', ...plata }]) === 'TOTAL — 2 casos');
  for (const id of ['m4p_planilla_novedades', 'm4p_ausentismo', 'm4p_novedades']) {
    assert(`TOTAL: ${id} no suma días con horas ni con pesos`, columnasDe({ controlId: id, filas: [] }).filter(c => c.num).every(c => c.total === false));
  }
  assert('TOTAL: el tope de cada legajo no se suma', columnasDe({ controlId: 'm4p_aportes' }).find(c => c.key === 'topeEf').total === false && columnasFiscal({ controlId: 'm4p_aportes_sac' }).find(c => c.key === 'tope').total === false);

  const enc = encabezadosCsv(columnasDe({ controlId: 'm4p_aportes' }));
  assert('CSV de Aportes: cada Retenido, Esperado y Diferencia dice de qué es', enc.includes('Jubilación: Retenido') && enc.includes('Obra social: Diferencia') && enc.includes('Remuneración'), enc);
  for (const [id, cols] of [['m4p_netos', columnasDe], ['m4p_aportes', columnasDe], ['m4p_cargas_familia', columnasFiscal], ['m4p_siradig', columnasFiscal], ['m4p_desglosada', columnasDe]]) {
    const e = encabezadosCsv(cols({ controlId: id, conGanancias: true }));
    assert(`CSV de ${id}: ningún encabezado repetido`, new Set(e).size === e.length, e);
  }

  const dos = [{ legajo: '1', netoDesglosada: 100, netoLiquidado: 150, diferencia: -50 }, { legajo: '2', netoDesglosada: null, netoLiquidado: 80, diferencia: null }];
  const deDesg = columnasDe({ controlId: 'm4p_desglosada' });
  assert('Diferencia: con un legajo de un solo lado, el pie dice que no es la resta de los totales', pie('m4p_desglosada', dos) === 'TOTAL — 2 legajos 100,00 230,00 -50,00' && notaDeDiferencia(deDesg, dos).includes('no es la resta'), pie('m4p_desglosada', dos));
  assert('Diferencia: si todos tienen los dos lados no hay nada que aclarar', notaDeDiferencia(deDesg, dos.slice(0, 1)) === '' && notaDeDiferencia(columnasDe({ controlId: 'm4p_negativos' }), [{ legajo: '1', valor: null }]) === '');
  // La nota sale si los totales no cierran, estén o no las dos columnas en la misma banda (D-184).
  const deAcred = columnasDe({ controlId: 'm4p_acreditacion' });
  const acred = [{ legajo: '1', neto: 12000, acreditado: 12000, diferencia: 0 }, { legajo: '2', neto: 4520, acreditado: null, diferencia: null }];
  assert('Diferencia: en Acreditación, con una paga sin acreditar, el pie lo aclara', notaDeDiferencia(deAcred, acred).includes('no es la resta') && notaDeDiferencia(deAcred, acred.slice(0, 1)) === '');
  assert('Diferencia: un aviso de archivo sin importes no hace falta aclararlo', notaDeDiferencia(deAcred, [acred[0], { legajo: '', neto: null, acreditado: null, diferencia: null }, { legajo: '3', neto: 0, acreditado: null, diferencia: null }]) === '');
  const deCargas = columnasFiscal({ controlId: 'm4p_cargas_familia' });
  const carga = { espC: 100, compC: 90, difC: -10, espH: null, compH: null, difH: null };
  assert('Diferencia: en Cargas de familia, lo que falta y vale cero no hace que el pie lo aclare', notaDeDiferencia(deCargas, [{ legajo: '1', ...carga, compH: 0 }]) === '' && notaDeDiferencia(deCargas, [{ legajo: '1', ...carga, compH: 50 }]).includes('no es la resta'));
  for (const [id, cols] of [['m4p_aportes', columnasDe], ['m4p_desglosada', columnasDe], ['m4p_acreditacion', columnasDe], ['m4p_cargas_familia', columnasFiscal], ['m4p_aportes_sac', columnasFiscal]]) {
    const cs = cols({ controlId: id, conBaseMeta4: true }), difs = cs.filter(c => c.label === 'Diferencia');
    assert(`Diferencia: ${id} dice qué dos columnas resta`, difs.length > 0 && difs.every(d => d.resta?.length === 2 && d.resta.every(k => cs.some(c => c.key === k && c.num))), difs);
  }
}
{
  // PQA-14. Un anticipo suelto el 30 no corre el cierre del 25.
  const pago = (l, dia, col = 'IMP_NETO', v = 1000) => fila(l, dia, `${dia.slice(0, 7)}-01`, col, v);
  const acum = [...['1', '2', '3'].flatMap(l => [pago(l, '2026-10-25'), pago(l, '2026-11-25')]), pago('1', '2026-10-30', 'IMP_NETO', 100), pago('4', '2026-11-25')];
  const alta = (l, d) => ({ ID_EMPLEADO: l, FEC_ALTA_EMPLEADO: d, FEC_BAJA: '' });
  const r = correr(runM4pDotacion, { acumulado_largo: acum, hist_empresas: hist(['1', '2', '3', '4']), fases_alta: [alta('1', '2020-01-01'), alta('2', '2020-01-01'), alta('3', '2020-01-01'), alta('4', '2026-10-27')] });
  assert('PQA-14: quien ingresó después de la mensual y antes de un pago suelto es un alta del mes', r.conteos.alertas === 0 && r.cuenta.cuadra && r.notas.some(n => n.includes('(2026-10-25')), { f: r.filas, n: r.notas });
}

assert(`legajosAlerta: ${corridasRevisadas()} corridas revisadas, ninguna con conteo incoherente`, corridasRevisadas() > 0, corridasRevisadas());

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail > 0) process.exit(1);
