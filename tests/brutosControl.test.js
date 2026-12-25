// brutosControl.test.js — Test del control "Brutos" (modo Controlar y Generar
// Reporte). No existía un test dedicado para este control.
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/brutosControl.test.js
//
// Cubre:
//   1. Consolidación por legajo en los DOS lados (D-042) — Brutos consolidaba
//      el Tabulado pero recorría el reporte fila por fila hasta la Fase 1.
//   2. El falso verde de Paso 5 (specs/contrato-export.md, D-041): si
//      `salBaseColumn`/`aCuFutAumenColumn` no están mapeados en el archivo de
//      Brutos, "0 diferencias" no es un resultado limpio — es que no se pudo
//      comparar nada.
//   3. Que el modo "Generar Reporte" usa el contrato compartido (Paso 4a):
//      las 11 columnas salen siempre, layout:'fijo'.
//
// Datos 100% inventados (legajos '1'/'2'/'3', apellidos Sanguinetti/Falcioni).

globalThis.document = { addEventListener: () => {} };

const {
  runBrutos, summarizeBrutos, runBrutosReporte, summarizeBrutosReporte, renderBrutosResults,
} = await import('./js/controls/brutos.js');
const { EXPORT_CONTRACTS } = await import('./js/exports/contracts.js');
const { htmlDelResumen, tarjeta } = await import('./tests/helpers/solapaResumen.js');

let ok = 0, fail = 0;
function assert(desc, val) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc); fail++; }
}

const mapping = {
  brutos: { legajoColumn: 'Legajo', salBaseColumn: 'SAL_BASE', aCuFutAumenColumn: 'A_CTA_FUT_AUMEN' },
  tab: { empleadoColumn: 'Legajo', tabSalBaseColumn: 'SAL_BASE_TAB', tabACuFutAumenColumn: 'ACFA_TAB' },
};

// ── 1. Consolidación por legajo, los DOS lados ───────────────────────────────

const brutosDosFilas = [
  { Legajo: '1', SAL_BASE: '600', A_CTA_FUT_AUMEN: '0' },  // mensual
  { Legajo: '1', SAL_BASE: '400', A_CTA_FUT_AUMEN: '0' },  // baja
  { Legajo: '2', SAL_BASE: '300', A_CTA_FUT_AUMEN: '0' },  // una sola
];
const tabConsolidado = [
  { Legajo: '1', SAL_BASE_TAB: '1000', ACFA_TAB: '0' },
  { Legajo: '2', SAL_BASE_TAB: '300',  ACFA_TAB: '0' },
];

const rCons = runBrutos(brutosDosFilas, tabConsolidado, mapping);
assert('el reporte con dos filas del mismo legajo sale consolidado en una',
  rCons.rows.length === 2);
const leg1 = rCons.rows.find(r => r.legajo === '1');
assert('SAL_BASE se suma (600+400=1000), no se pisa', Math.abs(leg1.salBase - 1000) < 0.01);
assert('contra el Tabulado (1000) no queda diferencia', Math.abs(leg1.ctrlSalBase) < 0.01);

// ── 2. El falso verde de Paso 5 (D-041) ──────────────────────────────────────

const mappingSinSalBase = {
  brutos: { legajoColumn: 'Legajo', salBaseColumn: '', aCuFutAumenColumn: '' }, // sin mapear
  tab: { empleadoColumn: 'Legajo', tabSalBaseColumn: 'SAL_BASE_TAB', tabACuFutAumenColumn: 'ACFA_TAB' },
};
const brutosSinMapear = [
  { Legajo: '1', SAL_BASE: '999', A_CTA_FUT_AUMEN: '999' }, // el archivo SÍ trae datos...
  { Legajo: '2', SAL_BASE: '999', A_CTA_FUT_AUMEN: '999' },
];
const tabConSueldosReales = [
  // ...pero al no estar mapeada la columna, nunca se leen. El Tabulado SÍ
  // tiene sueldos reales — sin distinguir "evaluado" de "algún valor en
  // cualquiera de los dos lados", esto se leía como "todo verificado, sin
  // diferencias".
  { Legajo: '1', SAL_BASE_TAB: '850000', ACFA_TAB: '30000' },
  { Legajo: '2', SAL_BASE_TAB: '920000', ACFA_TAB: '30000' },
];

const rNada = runBrutos(brutosSinMapear, tabConSueldosReales, mappingSinSalBase);
const sNada = summarizeBrutos(rNada);

assert('con las columnas sin mapear, ctrlSalBase/ctrlACuFutAumen son null en TODAS las filas',
  rNada.rows.every(r => r.ctrlSalBase === null && r.ctrlACuFutAumen === null));
assert('unitsEvaluated es 0 pese a que hay 2 legajos con sueldos reales en el Tabulado',
  sNada.unitsEvaluated === 0 && sNada.unitsTotal === 2);
assert('status pasa a "error" — no "success": un control que verificó CERO legajos no es un resultado limpio',
  sNada.status === 'error');
assert('el headline avisa que nada se pudo comparar',
  sNada.headline.includes('ninguno se pudo comparar'));
assert('el contextNote pide revisar el mapeo, no dice "verificados"',
  !sNada.contextNote.includes('verificados') && sNada.contextNote.includes('mapeo'));
assert('los dos insights avisan "sin datos para comparar"',
  sNada.insights.every(i => i.type === 'warning' && i.label.includes('sin datos para comparar')));

// Caso de control: con datos reales y coincidentes, sigue en 'success'.
const rOk = runBrutos(
  [{ Legajo: '1', SAL_BASE: '850000', A_CTA_FUT_AUMEN: '30000' }],
  [{ Legajo: '1', SAL_BASE_TAB: '850000', ACFA_TAB: '30000' }],
  mapping
);
const sOk = summarizeBrutos(rOk);
assert('con datos reales y coincidentes: unitsEvaluated === unitsTotal y status "success"',
  sOk.unitsEvaluated === sOk.unitsTotal && sOk.status === 'success');

// Cobertura parcial: SAL_BASE mapeado y limpio, A_CTA_FUT_AUMEN no — no debe
// forzar 'error' completo.
const mappingParcial = {
  brutos: { legajoColumn: 'Legajo', salBaseColumn: 'SAL_BASE', aCuFutAumenColumn: '' },
  tab: { empleadoColumn: 'Legajo', tabSalBaseColumn: 'SAL_BASE_TAB', tabACuFutAumenColumn: 'ACFA_TAB' },
};
const rParcial = runBrutos(
  [{ Legajo: '1', SAL_BASE: '850000', A_CTA_FUT_AUMEN: '999' }],
  [{ Legajo: '1', SAL_BASE_TAB: '850000', ACFA_TAB: '999' }],
  mappingParcial
);
const sParcial = summarizeBrutos(rParcial);
assert('cobertura parcial: unitsEvaluated > 0 (SAL_BASE sí se comparó)', sParcial.unitsEvaluated > 0);
assert('cobertura parcial: NO fuerza error completo', sParcial.status !== 'error');

// ── 3. Generar Reporte usa el contrato compartido (Paso 4a) ─────────────────

const mappingReporte = {
  tab: {
    empleadoColumn: 'Legajo',
    tabSalBaseColumn: 'SAL_BASE_TAB',
    // tabACuFutAumenColumn y el resto quedan sin mapear a propósito.
  },
  period: '2026-04',
};
const tabReporte = [
  { Legajo: '1', SAL_BASE_TAB: '850000' },
  { Legajo: '2', SAL_BASE_TAB: '920000' },
];
const rRep = runBrutosReporte(null, tabReporte, mappingReporte);

assert('Generar Reporte: una fila por legajo', rRep.rows.length === 2);
assert('Generar Reporte: summarizeBrutosReporte no tira semáforo (no hay 2ª fuente)',
  summarizeBrutosReporte(rRep).unit === null);

const contract = EXPORT_CONTRACTS.brutos_reporte;
assert('el contrato de Brutos Reporte tiene 11 columnas',
  contract.columns.length === 11);
assert('cada row de runBrutosReporte tiene TODAS las keys del contrato, aunque no estén mapeadas',
  rRep.rows.every(r => contract.columns.every(c => c.key in r)));
assert('la columna aCuFutAumen (no mapeada en este ejemplo) queda null, no desaparece',
  rRep.rows.every(r => r.aCuFutAumen === null));
assert('la columna salBase (sí mapeada) trae el dato real',
  rRep.rows.find(r => r.legajo === '1').salBase === 850000);

// ── El empleado que está en un solo archivo, y qué se cuenta (D-140) ──────────
{
  const { semaforoTierOf } = await import('./js/controls/semaforo.js');
  const m = {
    brutos: { legajoColumn: 'Legajo', salBaseColumn: 'SAL_BASE', aCuFutAumenColumn: '__omitido__' },
    tab: { empleadoColumn: 'Legajo', tabSalBaseColumn: 'SAL_BASE_TAB', tabACuFutAumenColumn: '__omitido__' },
  };
  const enRep = (...xs) => xs.map(([l, v]) => ({ Legajo: l, SAL_BASE: v }));
  const enTab = (...xs) => xs.map(([l, v]) => ({ Legajo: l, SAL_BASE_TAB: v }));
  const correr = (a, b, map = m) => { const res = runBrutos(a, b, map); return { res, s: summarizeBrutos(res) }; };
  const cierra = (puente) => {
    const [t, , rp] = puente.steps.map(x => x.amount);
    return { t, rp };
  };

  const soloRep = correr(enRep(['1', 100], ['2', 200], ['3', 300]), enTab(['1', 100]));
  assert('dos que están sólo en el reporte: 2 de 3 con diferencia',
    soloRep.s.unitsWithDiff === 2 && soloRep.s.unitsTotal === 3 && /2 no están en el Tabulado/.test(soloRep.s.headline));

  const soloTab = correr(enRep(['1', 100]), enTab(['1', 100], ['2', 200], ['3', 300], ['4', 0]));
  assert('dos que están sólo en el Tabulado con importe: 2 de 3; el que tiene 0 no cuenta',
    soloTab.s.unitsWithDiff === 2 && soloTab.s.unitsTotal === 3 && semaforoTierOf(soloTab.s, 5) === 'error');
  assert('…y el titular dice de qué lado faltan', soloTab.s.headline.includes('2 no están en el Reporte de Brutos'));
  assert('…salen en las filas del cruce, marcados',
    soloTab.res.rows.filter(r => r.soloEn === 'tabulado').map(r => r.legajo).join() === '2,3');
  assert('…y el puente cierra contra los totales reales de los dos archivos',
    cierra(soloTab.res.bridge).t === 600 && cierra(soloTab.res.bridge).rp === 100);

  const ajeno = correr(enRep(['1', 100], ['2', 200]), enTab(['8', 100], ['9', 200]));
  assert('ningún empleado en común: "Sin controlar" y no un rojo con toda la nómina',
    semaforoTierOf(ajeno.s, 5) === 'unchecked' && ajeno.s.unitsWithDiff === 0);
  assert('…y el titular manda a revisar el archivo o la columna de legajo',
    /Ningún empleado coincide.*columna de legajo/.test(ajeno.s.headline));

  // 500 en la nómina, 20 con el concepto, 8 mal: es 8 de 20, no 8 de 500.
  const legajos = Array.from({ length: 500 }, (_, i) => String(i + 1));
  const muchos = correr(
    enRep(...legajos.map((l, i) => [l, i < 20 ? 1000 : 0])),
    enTab(...legajos.map((l, i) => [l, i < 8 ? 1500 : i < 20 ? 1000 : 0])));
  assert('el porcentaje se mide sobre quienes tienen el concepto: 8 de 20, rojo',
    muchos.s.unitsWithDiff === 8 && muchos.s.unitsTotal === 20 && semaforoTierOf(muchos.s, 5) === 'error');

  const igual = [enRep(['1', 100]), enTab(['1', 100])];
  assert('un concepto declarado ausente (⊘) no frena el verde',
    semaforoTierOf(correr(...igual).s, 5) === 'ok');
  const sinColumna = correr(...igual, { ...m, brutos: { ...m.brutos, aCuFutAumenColumn: '' }, tab: { ...m.tab, tabACuFutAumenColumn: 'ACFA_TAB' } });
  assert('…pero uno sin columna asignada sí: amarillo, y dice cuál',
    semaforoTierOf(sinColumna.s, 5) === 'warn' && sinColumna.s.headline.includes('A_CTA_FUT_AUMEN sin comparar'));

  // Uno falta de un lado y otro del otro, por el mismo importe: restando los totales daba 0,00 en verde.
  const cruzados = correr(enRep(['1', 100], ['2', 200]), enTab(['1', 100], ['3', 200])).res;
  const htmlCruzados = htmlDelResumen(renderBrutosResults, cruzados);
  const tCruzados = tarjeta(htmlCruzados, 'Dif. SAL_BASE');
  assert('dos faltantes que se compensan: la tarjeta del concepto no sale en verde y dice que van aparte',
    tCruzados.tone === 'warn' && tCruzados.texto.includes('sin los que están en un solo archivo'));
  assert('…y el veredicto no habla de una diferencia de 0,00', !htmlCruzados.includes('Diferencia neta'));

  const mezcla = correr(enRep(['1', 100], ['2', 200]), enTab(['1', 130], ['3', 900])).res;
  const htmlMezcla = htmlDelResumen(renderBrutosResults, mezcla);
  const comparada = mezcla.bridge.steps.find(x => x.label === 'Diferencia comparada').amount;
  assert('con un importe distinto y dos faltantes: la tarjeta muestra la diferencia comparada, la misma del puente',
    comparada === 30 && tarjeta(htmlMezcla, 'Dif. SAL_BASE').tone === 'error' && tarjeta(htmlMezcla, 'Dif. SAL_BASE').texto.includes(' 30,00 '));
  assert('…y el veredicto también, aclarando quiénes no entran',
    /Diferencia neta de <strong>30,00<\/strong> en SAL_BASE \(Tab − Brutos\), sin los que están en un solo archivo\./.test(htmlMezcla));

  const compensados = tarjeta(htmlDelResumen(renderBrutosResults, correr(enRep(['1', 100], ['2', 200]), enTab(['1', 150], ['2', 150])).res), 'Dif. SAL_BASE');
  assert('dos importes distintos que se compensan: 0,00 en rojo y dice cuántos son',
    compensados.tone === 'error' && compensados.texto.includes('2 con diferencia, que se compensan'));
  assert('todo comparado y todo igual: la tarjeta sigue en verde, sin aclaraciones',
    JSON.stringify(tarjeta(htmlDelResumen(renderBrutosResults, correr(...igual).res), 'Dif. SAL_BASE')) === '{"tone":"ok","texto":"Dif. SAL_BASE 0,00"}');

  // El mismo legajo escrito distinto en cada archivo.
  const conCeros = correr(enRep(['007', 100]), enTab(['7', 100]));
  assert('"007" en el reporte y "7" en el Tabulado son el mismo empleado: verde',
    conCeros.res.rows.length === 1 && semaforoTierOf(conCeros.s, 5) === 'ok');
  assert('…salvo que el cliente pida el legajo tal cual: ahí son dos',
    correr(enRep(['007', 100]), enTab(['7', 100]), { ...m, legajoKeyMode: 'trim' }).res.rows.length === 2);

  // Declarado ausente de un lado y con importes del otro: el analista ya decidió que no se controla.
  const conDos = (l, a, b) => [{ Legajo: l, SAL_BASE: a, ACFA: b, SAL_BASE_TAB: a, ACFA_TAB: b }];
  for (const [lado, cambio] of [
    ['reporte', { tab: { ...m.tab, tabACuFutAumenColumn: 'ACFA_TAB' } }],
    ['Tabulado', { brutos: { ...m.brutos, aCuFutAumenColumn: 'ACFA' } }],
  ]) {
    const { res, s } = correr(conDos('1', 100, 70), conDos('1', 100, 70), { ...m, ...cambio });
    assert(`un concepto declarado ausente en el ${lado}, con importes en el otro archivo, no frena el verde`,
      semaforoTierOf(s, 5) === 'ok' && s.headline.includes('todos coinciden')
      && res.rows[0].aCuFutAumen !== res.rows[0].tabValAcu);
  }

  const vieja = correr(...igual).res;
  delete vieja.fuera; vieja.rows.forEach(r => delete r.soloEn);
  assert('una corrida guardada antes de este cambio se sigue pudiendo resumir',
    summarizeBrutos(vieja).unitsTotal === 1);

  // Esas corridas no guardaron si el empleado faltaba en un archivo: el texto no lo puede afirmar.
  const envejecer = (res) => { delete res.fuera; res.rows.forEach(r => delete r.soloEn); return res; };
  const viejaParcial = envejecer(correr(enRep(['1', 100], ['2', 200]), enTab(['1', 100])).res);
  const sParcialVieja = summarizeBrutos(viejaParcial);
  const todoVieja = JSON.stringify([sParcialVieja.headline, sParcialVieja.contextNote, sParcialVieja.insights]);
  assert('corrida vieja con un empleado de un solo lado: lo dice sin afirmar que esté en los dos',
    sParcialVieja.headline.includes('1 con dato de un solo lado') && !/en el otro archivo|están en los dos/.test(todoVieja));
  assert('…y la tarjeta del concepto tampoco sale en verde',
    tarjeta(htmlDelResumen(renderBrutosResults, viejaParcial), 'Dif. SAL_BASE').tone === 'warn');
  const htmlViejaNada = htmlDelResumen(renderBrutosResults, envejecer(correr(enRep(['1', 100]), enTab(['8', 100])).res));
  assert('corrida vieja sin nada comparado: "ninguno se pudo comparar", no "están en los dos archivos"',
    htmlViejaNada.includes('Ninguno se pudo comparar') && !htmlViejaNada.includes('están en los dos archivos'));
}

// ── Un importe ilegible en una de dos liquidaciones (D-184) y el TOTAL sin nada comparado ──
{
  const { semaforoTierOf } = await import('./js/controls/semaforo.js');
  const enRep = (...xs) => xs.map(([Legajo, SAL_BASE]) => ({ Legajo, SAL_BASE, A_CTA_FUT_AUMEN: 0 }));
  const enTab = (...xs) => xs.map(([Legajo, SAL_BASE_TAB]) => ({ Legajo, SAL_BASE_TAB, ACFA_TAB: 0 }));
  const correr = (rep, tab, m = mapping) => {
    const res = runBrutos(rep, tab, m);
    const s = summarizeBrutos(res);
    return { res, s, tier: semaforoTierOf(s, 5) };
  };
  for (const v of ['S/D', '#N/A']) {
    const uno = correr(enRep(['1', 100], ['2', 200]), enTab(['1', v], ['2', 200]));
    const dos = correr(enRep(['1', 100], ['2', 200]), enTab(['1', 100], ['1', v], ['2', 200]));
    assert(`${v} en una de dos liquidaciones: sin comparar, igual que con una sola`,
      dos.tier === 'warn' && dos.tier === uno.tier && dos.s.headline === uno.s.headline && dos.s.unitsWithDiff === 0
      && dos.res.rows[0].tabValSal === null && dos.res.rows[0].ctrlSalBase === null);
    const rep = correr(enRep(['1', 100], ['1', v], ['2', 200]), enTab(['1', 100], ['2', 200]));
    assert(`${v} en una de dos filas del reporte: tampoco da verde`, rep.tier === 'warn' && rep.res.rows[0].salBase === null);
  }
  const vacia = correr(enRep(['1', 100]), enTab(['1', 100], ['1', '']));
  assert('una celda vacía en una de las dos se suma como hoy: cierra', vacia.tier === 'ok' && vacia.res.rows[0].tabValSal === 100);
  const falta = correr(enRep(['1', 100]), enTab(['1', 100], ['2', 50], ['2', 'S/D']));
  assert('el que sólo está en el Tabulado con un importe ilegible no desaparece: falta en el reporte',
    falta.res.rows.length === 2 && falta.s.unitsWithDiff === 1);

  const gen = summarizeBrutosReporte(runBrutosReporte([], enTab(['1', 100], ['1', 'S/D'], ['2', 200]), { tab: mapping.tab, period: '2026-11' }));
  assert('Generar Reporte dice que un importe sale vacío',
    gen.headline.includes('1 legajo sale con un importe vacío porque el del Tabulado no se puede leer.'));
  assert('…y sin ilegibles no agrega nada', !/no se puede leer/.test(
    summarizeBrutosReporte(runBrutosReporte([], enTab(['1', 100]), { tab: mapping.tab, period: '2026-11' })).headline));
}

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail > 0) process.exit(1);
