// legajosDistintos.test.js — "Legajos con diferencia" cuenta cada legajo UNA vez (paso 4 del plan de uso de la
// pantalla Paquete Meta4). Correr desde la raíz del proyecto:
//   node --input-type=module < tests/legajosDistintos.test.js
//
// Hasta ahora el número de arriba sumaba los `unitsWithDiff` de cada control: un legajo marcado en tres controles
// contaba tres veces. Ahora cada control del paquete publica QUIÉNES marcó (`resumen.unitKeys`) y la pantalla cuenta
// la unión. Datos inventados: legajos 1 a 5.
//
// Lo que fija, en orden de qué cuesta más caro si se rompe:
//   1. El total es la unión: dos controles con un legajo en común dan menos que la suma de las tarjetas.
//   2. Si un control con diferencias no dice quiénes son, el total NO se aproxima sumando.
//   3. Un control que cuenta en otra unidad (el 19, parámetros) queda fuera de la cuenta y se dice al lado.
//   4. Los dos `summarize` del paquete publican las claves sólo cuando coinciden con su propio conteo.

import 'fake-indexeddb/auto';
import Dexie from 'dexie';
globalThis.Dexie = Dexie;
globalThis.document = { addEventListener: () => {}, querySelector: () => null, querySelectorAll: () => [] };
globalThis.window   = { matchMedia: () => ({ matches: false }), addEventListener: () => {} };

const { buildHeroHtml } = await import('./js/ui/controlsResults.js');
const { summarizeM4pNetos } = await import('./js/controls/meta4Paquete.js');
const { summarizeM4pSiradig, summarizeM4pParametrosVigencia } = await import('./js/controls/meta4PaqueteFiscal.js');
const { legajosDeFilas } = await import('./js/controls/consolidate.js');
const { resumenPorLegajo, resumenStats } = await import('./js/controls/resumenStats.js');

let ok = 0, fail = 0;
function assert(desc, val, detalle) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc, detalle !== undefined ? `\n    ${JSON.stringify(detalle)}` : ''); fail++; }
}

const UMBRAL = 2;
function mk(controlId, label, unitsTotal, legajos, tier, { unit = 'legajo' } = {}) {
  return {
    row: { controlId }, ctrl: { label }, tier,
    summary: {
      unit, unitsTotal, unitsWithDiff: legajos.length, status: tier === 'error' ? 'error' : 'warning',
      diffTotalAmount: null, worstCase: null, contextNote: null, headline: null,
      resumen: resumenStats({ unit: null, rows: [], notApplicable: ['signed', 'buckets', 'group', 'cause', 'top', 'keys'] }),
    },
  };
}
/** Un item con `unitKeys` publicadas, como lo deja `resumenPorLegajo` en los summarize del paquete. */
function conClaves(controlId, label, unitsTotal, legajos, tier, opts = {}) {
  const c = mk(controlId, label, unitsTotal, legajos, tier, opts);
  const { rows, key, notApplicable } = resumenPorLegajo(legajos.map(String), legajos.length);
  c.summary.resumen = resumenStats({ unit: null, rows, key, notApplicable });
  return c;
}
const kpiValor = (html, label) => {
  const m = html.match(new RegExp(`<span class="rsm-kpi__value[^"]*">([^<]*)</span>\\s*<span class="rsm-kpi__label">${label}</span>`));
  return m ? m[1] : null;
};

// ── 1. La unión: el legajo repetido cuenta una vez ───────────────────────────
{
  const A = conClaves('m4p_netos', 'Variación de netos', 100, [1, 2, 3], 'error');
  const B = conClaves('m4p_bancarios', 'Datos bancarios', 100, [3, 4], 'warn');
  const C = conClaves('m4p_dotacion', 'Dotación', 100, [], 'ok');
  const hero = buildHeroHtml([A, B, C], [], UMBRAL);
  assert('el total de arriba son 4 legajos distintos y no 5 (3 + 2 con uno repetido)',
    kpiValor(hero.html, 'legajos con diferencia') === '4', kpiValor(hero.html, 'legajos con diferencia'));
  assert('los tocados por algún rojo siguen siendo sólo los del control en rojo (3)',
    kpiValor(hero.html, 'legajos tocados por algún rojo') === '3');
  assert('la suma de las tarjetas (3 + 2) NO aparece como total', !/rsm-kpi__value[^>]*>5</.test(hero.html));
}
{
  // Todos los marcados están en controles rojos: el total y los rojos coinciden y no se repite el número.
  const A = conClaves('m4p_netos', 'Variación de netos', 50, [1, 2], 'error');
  const B = conClaves('m4p_bancarios', 'Datos bancarios', 50, [2, 3], 'error');
  const hero = buildHeroHtml([A, B], [], UMBRAL);
  assert('con todo en rojo se muestra un solo número (3), el de los tocados por algún rojo',
    kpiValor(hero.html, 'legajos tocados por algún rojo') === '3' && kpiValor(hero.html, 'legajos con diferencia') === null);
}

// ── 2. Sin claves, el número no se inventa ───────────────────────────────────
{
  const A = conClaves('m4p_netos', 'Variación de netos', 100, [1, 2, 3], 'error');
  const B = mk('m4p_bancarios', 'Datos bancarios', 100, [3, 4], 'warn', {});
  const hero = buildHeroHtml([A, B], [], UMBRAL);
  assert('un control con diferencias que no dice quiénes son: no hay unión, y no se muestran los rojos como si fueran todos',
    kpiValor(hero.html, 'legajos tocados por algún rojo') === null);
  assert('...y el total se rotula como lo que es, una suma por control (5, con el 3 repetido), no como legajos distintos',
    kpiValor(hero.html, 'legajos con diferencia, sumados por control') === '5' && kpiValor(hero.html, 'legajos con diferencia') === null,
    kpiValor(hero.html, 'legajos con diferencia, sumados por control'));
  const uno = buildHeroHtml([conClaves('m4p_netos', 'Variación de netos', 100, [1, 2], 'error'), mk('m4p_bancarios', 'Datos bancarios', 100, [], 'ok')], [], UMBRAL);
  assert('con diferencias en un solo control no hace falta el aviso: el número ya es de personas distintas',
    kpiValor(uno.html, 'legajos tocados por algún rojo') === '2' && !uno.html.includes('sumados por control'));
}

// ── 3. Otra unidad: fuera de la cuenta y dicho ───────────────────────────────
{
  const A = conClaves('m4p_netos', 'Variación de netos', 100, [1, 2], 'error');
  const P = mk('m4p_parametros_vigencia', 'Parámetros con vigencia', 12, [], 'warn', { unit: 'parametro' });
  const hero = buildHeroHtml([A, P], [], UMBRAL);
  assert('el control de parámetros queda fuera de la cuenta de legajos y se nombra al lado',
    hero.html.includes('Fuera de este número, porque no cuentan por legajo: Parámetros con vigencia.'));
  const solos = buildHeroHtml([A, conClaves('m4p_dotacion', 'Dotación', 100, [], 'ok')], [], UMBRAL);
  assert('sin controles de otra unidad no hay aviso', !solos.html.includes('Fuera de este número'));
}

// ── 4. Los summarize del paquete ─────────────────────────────────────────────
{
  const res = (alertas, legajosAlerta) => ({
    controlId: 'm4p_netos', period: '2026-11', filas: [], notas: [], parametrosCliente: [],
    ...(legajosAlerta ? { legajosAlerta } : {}), conteos: { evaluados: 10, alertas },
  });
  const claves = (s) => s.resumen.unitKeys?.map(u => u.key) ?? null;
  assert('01: publica las claves de los legajos marcados', JSON.stringify(claves(summarizeM4pNetos(res(2, ['1', '2'])))) === '["1","2"]');
  assert('01: sin alertas no hay claves y no falta ninguna', claves(summarizeM4pNetos(res(0))) === null);
  assert('01: con alertas pero sin decir quiénes, no inventa claves', claves(summarizeM4pNetos(res(2))) === null);
  assert('01: si las claves no coinciden con el conteo, no se publican', claves(summarizeM4pNetos(res(3, ['1', '2']))) === null);
  assert('13 (Fiscal): publica las claves igual',
    JSON.stringify(claves(summarizeM4pSiradig({ ...res(1, ['4']), controlId: 'm4p_siradig' }))) === '["4"]');
  assert('19 cuenta parámetros, no legajos: no publica claves aunque se las pasen',
    claves(summarizeM4pParametrosVigencia({ ...res(1, ['4']), controlId: 'm4p_parametros_vigencia' })) === null);
  assert('el summarize del 19 declara su unidad (parámetro), distinta de legajo',
    summarizeM4pParametrosVigencia({ ...res(0), controlId: 'm4p_parametros_vigencia' }).unit === 'parametro');
}

// ── 5. El helper ─────────────────────────────────────────────────────────────
{
  const filas = [{ legajo: '1', alerta: true }, { legajo: '1', alerta: true }, { legajo: '2', alerta: false }, { legajo: '', alerta: true }, { legajo: '3', alerta: true }];
  assert('legajosDeFilas: distintos, en orden, sin vacíos y sólo los marcados', JSON.stringify(legajosDeFilas(filas)) === '["1","3"]');
  assert('legajosDeFilas: con otra condición', JSON.stringify(legajosDeFilas(filas, () => true)) === '["1","2","3"]');
}

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail > 0) process.exit(1);
