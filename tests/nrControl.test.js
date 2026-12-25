// nrControl.test.js — El cruce de NR contra el Tabulado: qué cuenta como diferencia, sobre cuántos se mide y
// qué pasa con una corrida guardada antes de que se sumara un concepto (D-140).
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/nrControl.test.js
//
// Datos 100% inventados.

globalThis.document = { addEventListener: () => {} };

const { runNr, summarizeNr, buildFichasNr, paraSaberNr, nrControlarRows, nrControlarTotalRow, NR_CONCEPTS } =
  await import('./js/controls/nr.js');
const { MARCA_OMITIDO } = await import('./js/controls/cruceDosLados.js');
const { EXPORT_CONTRACTS, OMITIDO } = await import('./js/exports/contracts.js');
const { autoDetectNrMapping, dudosasNr } = await import('./js/parsers/nrParser.js');
const { semaforoTierOf } = await import('./js/controls/semaforo.js');

let ok = 0, fail = 0;
function assert(desc, val, extra) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc, extra ?? ''); fail++; }
}

assert('la marca de "declarado ausente" del cruce es la misma que escribe el Paso 2', MARCA_OMITIDO === OMITIDO);

// Se controlan dos conceptos; los otros 17 están declarados ausentes.
const mapeo = (cambios = {}) => {
  const m = { nr: { legajoColumn: 'Legajo' }, tab: { empleadoColumn: 'Legajo' } };
  for (const c of NR_CONCEPTS) { m.nr[c.nrKey] = OMITIDO; m.tab[c.tabKey] = OMITIDO; }
  Object.assign(m.nr,  { asigPasColumn: 'AP', ajusteNrColumn: 'AJ' }, cambios.nr);
  Object.assign(m.tab, { tabAsigPasColumn: '1-AP', tabAjusteNrColumn: '2-AJ' }, cambios.tab);
  return m;
};
const enRep = (...xs) => xs.map(([Legajo, AP, AJ = null]) => ({ Legajo, AP, AJ }));
const enTab = (...xs) => xs.map(([Legajo, ap, aj = null]) => ({ Legajo, '1-AP': ap, '2-AJ': aj }));
const correr = (rep, tab, m = mapeo()) => {
  const res = runNr(rep, tab, m);
  return { res, s: summarizeNr(res) };
};

// ── El empleado que está en un solo archivo ──────────────────────────────────
{
  const { res, s } = correr(enRep(['1', 100]), enTab(['1', 100], ['2', 200, 50], ['3', 300], ['4', 0]));
  assert('dos sólo en el Tabulado con importe: 2 de 3 en rojo; el que tiene 0 no cuenta',
    s.unitsWithDiff === 2 && s.unitsTotal === 3 && semaforoTierOf(s, 5) === 'error', s.headline);
  assert('el titular dice de qué lado faltan', s.headline.includes('2 no están en el Reporte de NR'), s.headline);

  const [tab, dif, rep] = res.bridge.steps.map(x => x.amount);
  assert('el puente cierra contra los totales reales de los dos archivos', tab === 650 && rep === 100 && dif === 0,
    JSON.stringify(res.bridge.steps));

  const f = buildFichasNr(res.rows, res.codigos).find(x => x.id === '2');
  assert('la ficha del que falta en el reporte lo dice y muestra su importe del Tabulado',
    f.estado === 'conDif' && f.badge.text === 'No está en el Reporte de NR'
    && f.amountLabel === 'Importe en el Tabulado' && f.amount === 250 && f.aRevisar === 0, JSON.stringify(f.badge));
  assert('…y la conclusión no le echa la culpa al Tabulado',
    /al Reporte de NR le falta este legajo/.test(f.body.conclusion.text));

  const flat = nrControlarRows(res.rows, EXPORT_CONTRACTS.nr);
  assert('en el Excel sale con sus conceptos contados y la resta vacía, no en cero',
    flat.find(r => r.legajo === '2').difs === 2 && flat.find(r => r.legajo === '2').asigPas === null);
}
{
  const { s } = correr(enRep(['1', 100], ['2', 200], ['3', 300]), enTab(['1', 100]));
  assert('dos sólo en el reporte: 2 de 3', s.unitsWithDiff === 2 && s.unitsTotal === 3);
}
{
  const { s } = correr(enRep(['1', 100], ['2', 200]), enTab(['8', 100], ['9', 200]));
  assert('ningún empleado en común: "Sin controlar", no un rojo con toda la nómina',
    semaforoTierOf(s, 5) === 'unchecked' && s.unitsWithDiff === 0 && /Ningún empleado coincide/.test(s.headline), s.headline);
}

// ── El mismo legajo escrito distinto en cada archivo ─────────────────────────
{
  const archivos = [enRep(['007', 100]), enTab(['7', 100])];
  const { res, s } = correr(...archivos);
  assert('"007" en el reporte y "7" en el Tabulado son el mismo empleado: verde',
    res.rows.length === 1 && semaforoTierOf(s, 5) === 'ok', s.headline);
  assert('…salvo que el cliente pida el legajo tal cual: ahí son dos',
    correr(...archivos, { ...mapeo(), legajoKeyMode: 'trim' }).res.rows.length === 2);
}

// ── Sobre cuántos se mide ────────────────────────────────────────────────────
{
  const legajos = Array.from({ length: 500 }, (_, i) => String(i + 1));
  const { s } = correr(
    enRep(...legajos.map((l, i) => [l, i < 20 ? 1000 : 0])),
    enTab(...legajos.map((l, i) => [l, i < 8 ? 1500 : i < 20 ? 1000 : 0])));
  assert('8 mal sobre 20 que tienen NR, en una nómina de 500: rojo',
    s.unitsWithDiff === 8 && s.unitsTotal === 20 && semaforoTierOf(s, 5) === 'error');
}

// ── Lo que no se comparó ─────────────────────────────────────────────────────
{
  const iguales = [enRep(['1', 100, 7]), enTab(['1', 100, 7])];
  assert('todo igual, con los demás conceptos declarados ausentes: verde', semaforoTierOf(correr(...iguales).s, 5) === 'ok');
  assert('un concepto declarado ausente en el Tabulado, con importes en el reporte, no frena el verde',
    semaforoTierOf(correr(...iguales, mapeo({ tab: { tabAjusteNrColumn: OMITIDO } })).s, 5) === 'ok');
  assert('…ni al revés', semaforoTierOf(correr(...iguales, mapeo({ nr: { ajusteNrColumn: OMITIDO } })).s, 5) === 'ok');
  const { s } = correr(...iguales, mapeo({ tab: { tabAjusteNrColumn: '' } }));
  assert('un concepto sin columna asignada: amarillo, y dice cuál',
    semaforoTierOf(s, 5) === 'warn' && s.headline.includes('AJUSTE_NR sin comparar'), s.headline);
}

{
  // El 4418 se llama ASIG1_2010 en el reporte de Meta4.
  const headers = ['ID_EMPLEADO', 'ASIG_PAS', 'ASIG1_2010'];
  const m = autoDetectNrMapping(headers);
  assert('ASIG1_2010 se reconoce como AJUSTE_NR, sin preguntarlo y sin confundirlo con ASIG_PAS',
    m.ajusteNrColumn === 'ASIG1_2010' && m.asigPasColumn === 'ASIG_PAS' && dudosasNr(headers, m).length === 0);
}
{
  // Cinco sin columna en el Tabulado: el titular nombra dos, y tienen que ser los que traen importe.
  const sinCol = { tabReinHomeOficeColumn: '', tabIndemPreavisoColumn: '', tabSacPreavisoColumn: '', tabAjusteNrColumn: '' };
  const nr = { reinHomeOficeColumn: 'RH', indemPreavisoColumn: 'IP', sacPreavisoColumn: 'SP' };
  const { s } = correr(enRep(['1', 100, 7]), enTab(['1', 100]), mapeo({ nr, tab: sinCol }));
  assert('de los conceptos sin columna se nombra primero el que tiene importe',
    s.headline.includes('AJUSTE_NR, REIN_HOME_OFICE y 2 más sin comparar'), s.headline);
}
{
  const iguales = [enRep(['1', 100, 7], ['2', 50, 3]), enTab(['1', 100, 7], ['2', 50, 3])];
  const { res, s } = correr(...iguales, mapeo({ nr: { ajusteNrColumn: OMITIDO } }));
  assert('un concepto en ⊘ con importe se nombra, con cuánto, y no cambia el color', semaforoTierOf(s, 5) === 'ok'
    && s.headline.includes('declarado ausente (⊘), y tiene importe: AJUSTE_NR')
    && paraSaberNr(res).some(t => t.includes('AJUSTE_NR (Tabulado 10,00)')), s.headline);
  const conNombre = correr(enRep(['1', 100]).map(r => ({ ...r, ASIG1_2010: 9 })), enTab(['1', 100]),
    mapeo({ nr: { ajusteNrColumn: OMITIDO }, tab: { tabAjusteNrColumn: OMITIDO } }));
  assert('…también si se marcó ⊘ de los dos lados y la columna está en el archivo',
    paraSaberNr(conNombre.res).some(t => t.includes('AJUSTE_NR (Reporte de NR 9,00)')));
  assert('sin importe no se nombra', paraSaberNr(correr(enRep(['1', 100]), enTab(['1', 100]),
    mapeo({ tab: { tabAjusteNrColumn: OMITIDO } })).res).length === 0);
}
{
  const { s } = correr(enRep(['1', 100, 7]), enTab(['1', 100, 'S/D']));
  assert('un importe con el otro lado ilegible no se da por vacío', semaforoTierOf(s, 5) === 'warn'
    && s.headline.includes('1 con un importe que en el otro archivo está vacío o no se puede leer')
    && s.insights.some(i => /vacío o no se puede leer/.test(i.label)), s.headline);
}

// ── El mismo renglón dos veces en el reporte ─────────────────────────────────
{
  const legajos = ['1', '2', '3', '4', '5', '6', '7'];
  const rep = enRep(...legajos.map(l => [l, 100]), ...legajos.map(l => [l, 100]));
  const { res, s } = correr(rep, enTab(...legajos.map(l => [l, 100])));
  assert('los renglones idénticos se siguen sumando', res.rows.every(r => r.valores.asigPas.nrVal === 200));
  assert('…y se avisa cuántos son y de qué legajos, los primeros cinco',
    paraSaberNr(res).some(t => t.startsWith('7 renglones del Reporte de NR son idénticos') && t.includes('legajos 1, 2, 3, 4, 5 y 2 más'))
    && s.insights.some(i => i.value === 7 && /idénticos/.test(i.label)), paraSaberNr(res).join());
  const enCero = correr(enRep(['1', 100], ['1', 0], ['1', 0]), enTab(['1', 100]));
  assert('dos pagas sin ningún importe no son un renglón repetido', paraSaberNr(enCero.res).length === 0, paraSaberNr(enCero.res).join());
  const pagas = enRep(['1', 60], ['1', 60]).map((r, i) => ({ ...r, FEC_PAGO: i }));
  assert('dos pagas del mismo importe en fechas distintas no son un renglón repetido',
    paraSaberNr(correr(pagas, enTab(['1', 120])).res).length === 0);
}

// ── Una corrida guardada cuando AJUSTE_NR no existía ─────────────────────────
{
  const { res } = correr(enRep(['1', 100], ['2', 200]), enTab(['1', 150]));
  const vieja = JSON.parse(JSON.stringify(res));
  delete vieja.fuera;
  for (const r of vieja.rows) { delete r.valores.ajusteNr; delete r.soloEn; }

  let s, fichas, flat, total;
  try {
    s = summarizeNr(vieja);
    fichas = buildFichasNr(vieja.rows, vieja.codigos);
    flat = nrControlarRows(vieja.rows, EXPORT_CONTRACTS.nr);
    total = nrControlarTotalRow(flat, EXPORT_CONTRACTS.nr);
  } catch (e) { console.error(e); }
  assert('se resume, se dibuja y se exporta sin romperse', !!(s && fichas && flat && total));
  assert('…sin inventar un aviso por el concepto que no traía', s && !/sin comparar/.test(s.headline), s?.headline);
  assert('…el que no estaba en el Tabulado se reconoce igual', s?.unitsWithDiff === 2 && s?.unitsTotal === 2);
  assert('…y el concepto nuevo sale vacío en el Excel, no en cero',
    flat?.every(r => r.ajusteNr === null && r.nr_ajusteNr === null) && total?.ajusteNr === null);

  const limpia = JSON.parse(JSON.stringify(correr(enRep(['1', 100]), enTab(['1', 100])).res));
  delete limpia.fuera;
  for (const r of limpia.rows) delete r.valores.ajusteNr;
  const sl = summarizeNr(limpia);
  assert('una corrida vieja que cerraba sigue en verde y dice cuántos conceptos traía',
    semaforoTierOf(sl, 5) === 'ok' && sl.contextNote === '18 conceptos NR verificados', sl.contextNote);
}

// ── Un importe ilegible en una de dos liquidaciones (D-184) ──────────────────
{
  const nr = await import('./js/controls/nr.js');
  for (const v of ['S/D', '#N/A']) {
    const uno = correr(enRep(['1', 100], ['2', 200]), enTab(['1', v], ['2', 200]));
    const dos = correr(enRep(['1', 100], ['2', 200]), enTab(['1', 100], ['1', v], ['2', 200]));
    assert(`${v} en una de dos liquidaciones: sin comparar, igual que con una sola`,
      semaforoTierOf(dos.s, 5) === 'warn' && dos.s.headline === uno.s.headline && dos.s.unitsWithDiff === 0
      && dos.res.rows[0].valores.asigPas.tabVal === null, dos.s.headline);
    const rep = correr(enRep(['1', 100], ['1', v], ['2', 200]), enTab(['1', 100], ['2', 200]));
    assert(`${v} en una de dos filas del reporte: tampoco da verde`, semaforoTierOf(rep.s, 5) === 'warn', rep.s.headline);
  }
  assert('una celda vacía en una de las dos se suma como hoy: cierra',
    semaforoTierOf(correr(enRep(['1', 100]), enTab(['1', 100], ['1', ''])).s, 5) === 'ok');
  const gen = nr.summarizeNrReporte(nr.runNrReporte([], enTab(['1', 100], ['1', 'S/D'], ['2', 200]), { ...mapeo(), period: '2026-11' }));
  assert('Generar Reporte dice que un importe sale vacío', /1 legajo sale con un importe vacío/.test(gen.headline), gen.headline);
}

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail > 0) process.exit(1);
