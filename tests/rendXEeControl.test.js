// rendXEeControl.test.js — Control: Rendimiento x EE con el Tabulado de la otra empresa
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/rendXEeControl.test.js
//
// El Reporte de Costo Total trae a la gente de las dos empresas del cliente
// juntas; el Tabulado de cada empresa viene aparte. Este test fija:
//   1. Con los dos Tabulados, cada uno se lee con SU columna de legajo y SUS
//      columnas de concepto (el segundo trae otro orden y otros nombres de
//      columna), y todo se suma por legajo con la MISMA clave del cliente que
//      usa el reporte ('007' y '7' son el mismo empleado).
//   2. Un legajo con dos liquidaciones se suma, no se pisa.
//   3. Con un solo Tabulado el control corre igual y AVISA —en el resumen y en
//      los resultados— que los legajos de la otra empresa quedan sin comparar
//      (D-036).
//
// Datos 100% inventados: legajos '1'…'4' y jugadores de Banfield.

// rendXEe.js importa (transitivamente) módulos de UI que registran un listener
// a nivel de módulo — necesitan un `document` mínimo para importarse fuera del
// navegador. No se ejercita nada de esos módulos acá.
globalThis.document = { addEventListener: () => {} };

const { runRendXEe, summarizeRendXEe, renderRendXEeResults } = await import('./js/controls/rendXEe.js');
const { htmlDelResumen, tarjeta } = await import('./tests/helpers/solapaResumen.js');

let ok = 0, fail = 0;
function assert(desc, val, detalle) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc, detalle !== undefined ? `\n    ${JSON.stringify(detalle)}` : ''); fail++; }
}
const casi = (a, b, eps = 0.01) => a !== null && Math.abs(a - b) <= eps;

const GROUPING = {
  precio:   [{ code: '1003', sign: 1 }],
  estimulo: [],
  cargas:   [{ code: '6050', sign: 1 }, { code: '6110', sign: -1 }],
  provMes:  [],
  provCcss: [],
};

// Empresa A: el Tabulado principal del wizard.
const TAB_A = [
  { ID_EMPLEADO: '007', APELLIDO_NOMBRE: 'SANGUINETTI JAVIER', '1003-SUELDO': 500000, '6050-CARGA': 100000, '6110-DTO': 10000 },
  // Segunda liquidación del mismo legajo en el mes: se suma.
  { ID_EMPLEADO: '7',   APELLIDO_NOMBRE: 'SANGUINETTI JAVIER', '1003-SUELDO': 50000,  '6050-CARGA': 0,      '6110-DTO': 0 },
  { ID_EMPLEADO: '2',   APELLIDO_NOMBRE: 'ALBELLA GUSTAVO',    '1003-SUELDO': 300000, '6050-CARGA': 60000,  '6110-DTO': 0 },
];

// Empresa B: otro archivo, con OTRA columna de legajo y las columnas de
// concepto en otro orden (y con otro nombre después del código).
const TAB_B = [
  { '6110_DTO_X': 5000, LEG: '0003', NOMBRE: 'FALCIONI JULIO CESAR', '6050_CARGAS': 80000, '1003_SUELDO_B': 400000 },
  { '6110_DTO_X': 0,    LEG: '4',    NOMBRE: 'SILVA SANTIAGO',       '6050_CARGAS': 20000, '1003_SUELDO_B': 100000 },
];

const REPORTE = [
  { Legajo: '7',   CostoTotal: 640000 },   // 550.000 + 100.000 − 10.000 = 640.000 → cierra
  { Legajo: '002', CostoTotal: 360000 },   // 300.000 + 60.000 = 360.000 → cierra
  { Legajo: '3',   CostoTotal: 475000 },   // 400.000 + 80.000 − 5.000 = 475.000 → cierra
  { Legajo: '4',   CostoTotal: 125000 },   // 100.000 + 20.000 = 120.000 → 5.000 de diferencia
];

const baseMapping = () => ({
  costoTotal: { legajoColumn: 'Legajo', costoTotalColumn: 'CostoTotal' },
  tab:  { empleadoColumn: 'ID_EMPLEADO', apellidoNombreColumn: 'APELLIDO_NOMBRE' },
  conceptGrouping: GROUPING,
  // Sin `legajoKeyMode`: el default del cliente ('007' y '7' son el mismo).
});

// ── 1) Los dos Tabulados ─────────────────────────────────────────────────────
{
  const mapping = {
    ...baseMapping(),
    tab2: { empleadoColumn: 'LEG', apellidoNombreColumn: 'NOMBRE' },
    tab2Rows: TAB_B,
  };
  const res = runRendXEe(REPORTE, TAB_A, mapping);
  const fila = (leg) => res.rows.find(r => r.legajo === leg);

  assert('entran los dos Tabulados', res.tabulados === 2, res.tabulados);
  assert('ningún legajo del reporte queda sin Tabulado', res.summary.sinTabData === 0, res.summary);
  assert('ningún legajo de los Tabulados queda fuera del reporte', res.summary.soloEnTab === 0, res.summary);
  assert('4 legajos en total (las dos empresas)', res.summary.total === 4, res.summary);

  assert("legajo '7' del reporte junta '007' y '7' del Tabulado A: las dos liquidaciones se suman (640.000)",
    casi(fila('7')?.calcTotal, 640000) && casi(fila('7')?.precio, 550000), fila('7'));
  assert("legajo '002' del reporte matchea '2' del Tabulado A",
    casi(fila('002')?.calcTotal, 360000) && fila('002')?.dif === 0, fila('002'));
  assert("legajo '3' del reporte matchea '0003' del Tabulado B, leído con SUS columnas (475.000)",
    casi(fila('3')?.calcTotal, 475000) && casi(fila('3')?.cargas, 75000), fila('3'));
  assert('el nombre del Tabulado B sale de su propia columna de nombre',
    fila('3')?.nombre === 'FALCIONI JULIO CESAR', fila('3'));
  assert('legajo 4 (Tabulado B): 5.000 de diferencia, Reporte − Calculado',
    casi(fila('4')?.dif, 5000), fila('4'));
  assert('una sola diferencia en todo el cruce', res.summary.conDif === 1, res.summary);

  const s = summarizeRendXEe(res);
  assert('con los dos Tabulados no hay nota de aviso en la tarjeta', s.contextNote === null, s.contextNote);
  assert('el resumen informa que entraron 2 Tabulados',
    s.insights.some(i => i.value === 2 && /Tabulados cruzados/.test(i.label) && i.type === 'info'), s.insights);
  assert('sin avisos', res.avisos.length === 0, res.avisos);
  assert('el puente del tablero no lleva nota de Tabulado faltante',
    res.bridge.steps[0].note === undefined, res.bridge.steps[0]);
}

// ── 2) Un solo Tabulado: corre igual y avisa ─────────────────────────────────
{
  const res = runRendXEe(REPORTE, TAB_A, baseMapping());
  assert('con un solo Tabulado el control corre', Array.isArray(res.rows) && res.rows.length === 4);
  assert('entra 1 Tabulado', res.tabulados === 1, res.tabulados);
  assert('los 2 legajos de la otra empresa salen sin datos en Tabulado (no como diferencia)',
    res.summary.sinTabData === 2 && res.summary.conDif === 0, res.summary);

  const s = summarizeRendXEe(res);
  assert('la tarjeta lo avisa en su nota', /un solo Tabulado/.test(s.contextNote || ''), s.contextNote);
  assert('el resumen trae un aviso de 1 Tabulado, en amarillo',
    s.insights.some(i => i.value === 1 && i.type === 'warning' && /otra empresa/.test(i.label)), s.insights);
  assert('el tablero del Resumen lo dice en el Total Calculado del puente',
    /un solo Tabulado/.test(s.resumen.bridge.steps[0].note || ''), s.resumen.bridge.steps[0]);
}

// ── 3) La clave de legajo es la del cliente, en los dos Tabulados ────────────
{
  const mapping = {
    ...baseMapping(),
    legajoKeyMode: 'trim',
    tab2: { empleadoColumn: 'LEG', apellidoNombreColumn: 'NOMBRE' },
    tab2Rows: TAB_B,
  };
  const res = runRendXEe(REPORTE, TAB_A, mapping);
  // Con 'trim', '0003' (Tabulado B) y '3' (reporte) son empleados distintos.
  assert("con clave 'tal cual', '0003' del Tabulado B no matchea '3' del reporte",
    res.rows.some(r => r.legajo === '3' && r.sinTabData)
    && res.rows.some(r => r.legajo === '0003' && r.soloEnTab), res.rows.map(r => [r.legajo, r.sinTabData, r.soloEnTab]));
}

// ── 4) Un Tabulado sin columna de legajo no se usa en silencio ───────────────
{
  const mapping = { ...baseMapping(), tab2: {}, tab2Rows: TAB_B };
  const res = runRendXEe(REPORTE, TAB_A, mapping);
  assert('el Tabulado de la otra empresa sin columna de legajo queda afuera y se avisa',
    res.tabulados === 1 && res.avisos.some(a => /otra empresa/.test(a) && /legajo/.test(a)), res.avisos);
}

// ── 5) Una corrida guardada antes del segundo casillero no afirma nada ───────
{
  const res = runRendXEe(REPORTE, TAB_A, baseMapping());
  delete res.tabulados;
  const s = summarizeRendXEe(res);
  assert('sin el dato de Tabulados no hay insight ni nota sobre eso',
    s.contextNote === null && !s.insights.some(i => /Tabulado cruzado/.test(i.label)), s.insights);
}

// ── 6) RETIROS: la gente que sólo cobra retiro / apoyo financiero ────────────
// Con el Tabulado de la 03 de Marval (10-2026) el Costo Total del reporte es
// 9200-APOYO_FINAN + 9205-RETIRO. Ninguno está en la agrupación compartida:
// sin la columna RETIROS el control sumaba 0,00 y daba el Costo Total entero
// como diferencia.
{
  const TAB_RETIRO = [
    { LEG: '5', NOMBRE: 'LUCCHETTI CRISTIAN', '9200-APOYO_FINAN': 0,      '9205-RETIRO': 1000000, '8802-GTOS_PERSONAL': 7000 },
    { LEG: '6', NOMBRE: 'ERVITI WALTER',      '9200-APOYO_FINAN': 250000, '9205-RETIRO': 800000,  '8802-GTOS_PERSONAL': 0 },
  ];
  const reporte = [...REPORTE, { Legajo: '5', CostoTotal: 1000000 }, { Legajo: '6', CostoTotal: 1050000 }];
  const mapping = { ...baseMapping(), tab2: { empleadoColumn: 'LEG', apellidoNombreColumn: 'NOMBRE' }, tab2Rows: TAB_RETIRO };
  const res = runRendXEe(reporte, TAB_A, mapping);
  const fila = (leg) => res.rows.find(r => r.legajo === leg);

  assert('RETIROS suma 9200 + 9205', casi(fila('6').retiros, 1050000), fila('6'));
  assert('RETIROS entra en el Costo Total calculado y cierra contra el reporte',
    casi(fila('5').calcTotal, 1000000) && casi(fila('5').dif, 0) && casi(fila('6').dif, 0),
    [fila('5'), fila('6')]);
  assert('un concepto fuera de la agrupación (8802) no suma', casi(fila('5').precio, 0), fila('5'));
  assert('los legajos de la otra empresa sin retiro tienen RETIROS en 0, no null',
    fila('7').retiros === 0, fila('7'));
  assert('la leyenda conoce los conceptos de RETIROS',
    res.meta.conceptConfig.retiros.map(e => e.code).join() === '9200,9205'
    && res.meta.colByCode['9205'] === '9205-RETIRO', res.meta);
  assert('con conceptos hallados no hay aviso de "ningún concepto"',
    !res.avisos.some(a => /ningún concepto/.test(a)), res.avisos);
}

// ── 6 bis) Un código de RETIROS que la agrupación ya tiene no se cuenta dos veces
{
  const TAB_RETIRO = [{ LEG: '5', NOMBRE: 'LUCCHETTI CRISTIAN', '9200-APOYO_FINAN': 200, '9205-RETIRO': 1000 }];
  const grouping = { ...GROUPING, precio: [...GROUPING.precio, { code: '9205', sign: 1 }] };
  const mapping = { ...baseMapping(), conceptGrouping: grouping,
    tab2: { empleadoColumn: 'LEG', apellidoNombreColumn: 'NOMBRE' }, tab2Rows: TAB_RETIRO };
  const res = runRendXEe([{ Legajo: '5', CostoTotal: 1200 }], [], mapping);
  const f = res.rows.find(r => r.legajo === '5');
  assert('9205 ya en PRECIO: va sólo a PRECIO, y RETIROS se queda con 9200',
    casi(f.precio, 1000) && casi(f.retiros, 200) && casi(f.dif, 0), f);
}

// ── 7) Un Tabulado sin ningún concepto de la agrupación se avisa ─────────────
{
  const TAB_SIN = [{ LEG: '3', NOMBRE: 'FALCIONI JULIO CESAR', '7777-OTRO': 400000 }];
  const mapping = { ...baseMapping(), tab2: { empleadoColumn: 'LEG', apellidoNombreColumn: 'NOMBRE' }, tab2Rows: TAB_SIN };
  const res = runRendXEe(REPORTE, TAB_A, mapping);
  assert('se avisa que el Tabulado de la otra empresa no trae ningún concepto',
    res.avisos.some(a => /otra empresa/.test(a) && /ningún concepto/.test(a)), res.avisos);
  assert('el Tabulado principal, que sí trae conceptos, no se avisa',
    !res.avisos.some(a => a.startsWith('En el Tabulado no')), res.avisos);
}

// ── 8) FAL (concepto 6097) entra en el Costo Total calculado (D-126) ──────────
{
  const tab = [{ ID_EMPLEADO: '5', APELLIDO_NOMBRE: 'LUCCHETTI CRISTIAN', '9205-RETIRO': 1000, '6097-FAL': 7 }];
  const mapping = { ...baseMapping() };
  const res = runRendXEe([{ Legajo: '5', CostoTotal: 1007 }], tab, mapping);
  const f = res.rows.find(r => r.legajo === '5');
  assert('FAL suma el 6097 aunque la agrupación guardada no traiga la categoría',
    casi(f.fal, 7) && casi(f.calcTotal, 1007) && casi(f.dif, 0), f);
}

// ── 9) El verde sólo si de verdad se comparó (REN-7) ─────────────────────────
{
  const { semaforoTierOf } = await import('./js/controls/semaforo.js');
  const T = (leg, precio) => ({ ID_EMPLEADO: leg, APELLIDO_NOMBRE: 'SANGUINETTI JAVIER', '1003-SUELDO': precio });
  const dos = (tab2Rows) => ({ ...baseMapping(), tab2: baseMapping().tab, tab2Rows });
  const correr = (rep, tab, m = baseMapping()) => {
    const res = runRendXEe(rep.map(([Legajo, CostoTotal]) => ({ Legajo, CostoTotal })), tab, m);
    const s = summarizeRendXEe(res);
    return { res, s, tier: semaforoTierOf(s) };
  };

  const nadie = correr([['1', 1000], ['2', 2000]], [T('100', 5)], dos([T('200', 7)]));
  assert('no coincide ningún legajo: «Sin controlar», no verde ni toda la nómina en rojo',
    nadie.tier === 'unchecked' && nadie.s.unitsWithDiff === 0 && /Ningún legajo/.test(nadie.s.headline), nadie.s);

  const unLado = correr([['1', 1000], ['2', 2000]], [T('1', 1000)], dos([T('3', 700), T('4', 0)]));
  assert('con los dos Tabulados, el que está en un solo archivo es diferencia (de los dos lados)',
    unLado.s.unitsWithDiff === 2 && unLado.tier === 'error' && unLado.s.resumen.unitKeys.length === 2, unLado.s);
  assert('y el titular dice de qué lado está',
    /1 sólo en el reporte/.test(unLado.s.headline) && /1 sólo en el Tabulado/.test(unLado.s.headline), unLado.s.headline);

  const dif = tarjeta(htmlDelResumen(renderRendXEeResults, unLado.res), 'Dif. COSTO TOTAL')?.texto || '';
  assert('la tarjeta de la diferencia dice qué deja afuera y cuánto da el TOTAL de la Planilla',
    /COSTO TOTAL 0,00 sin contar 3 legajos que no se pudieron restar · con ésos, 1\.300,00: es el TOTAL de la Planilla en «Todos»/.test(dif), dif);
  assert('…y si se comparó a todos, no aclara nada',
    !/sin contar/.test(tarjeta(htmlDelResumen(renderRendXEeResults, correr([['1', 1000]], [T('1', 1000)]).res), 'Dif. COSTO TOTAL')?.texto));

  const unTab = correr([['1', 1000], ['2', 2000]], [T('1', 1000)]);
  assert('con un solo Tabulado, el del reporte sin par queda sin comparar: amarillo, no diferencia (D-036)',
    unTab.s.unitsWithDiff === 0 && unTab.tier === 'warn', unTab.s);
  assert('y si no falta nadie, un solo Tabulado sigue en verde', correr([['1', 1000]], [T('1', 1000)]).tier === 'ok');

  const ilegible = correr([['1', 1000], ['2', '#N/A']], [T('1', 1000), T('2', 500)]);
  assert('un Costo Total ilegible impide el verde y se dice',
    ilegible.tier === 'warn' && /1 legajo con el Costo Total vacío o ilegible/.test(ilegible.s.headline), ilegible.s);
  assert('si no se pudo leer ninguno: «Sin controlar»',
    correr([['1', '#N/A']], [T('1', 1000)]).tier === 'unchecked');

  const dosFilas = correr([['1', 400], ['001', 600], ['2', 500]], [T('1', 1000), T('2', 500)]);
  assert('un empleado en dos filas del reporte se suma y se compara una vez: 400 + 600 contra 1.000 cierra',
    dosFilas.tier === 'ok' && dosFilas.s.unitsTotal === 2 && dosFilas.res.rows[0].repTotal === 1000 && dosFilas.res.rows[0].dif === 0, dosFilas.res.rows);
  assert('y se dice cuántos venían así', dosFilas.s.insights.some(i => i.type === 'info' && i.value === 1 && /más de una fila/.test(i.label)));
  const difEnDos = correr([['1', 400], ['1', 650]], [T('1', 1000)]);
  assert('si la suma no da, es una sola diferencia (50)', difEnDos.s.unitsWithDiff === 1 && difEnDos.res.rows[0].dif === 50);
  const mitad = correr([['1', 400], ['1', '#N/A'], ['2', 500]], [T('1', 1000), T('2', 500)]);
  assert('si una de sus filas no se puede leer, queda sin comparar y no como diferencia',
    mitad.tier === 'warn' && mitad.s.unitsWithDiff === 0 && mitad.res.rows[0].dif === null, mitad.s);
  const vacia = correr([['1', 1000], ['1', '']], [T('1', 1000)]);
  assert('una fila vacía del mismo empleado no molesta', vacia.tier === 'ok' && vacia.res.rows[0].repTotal === 1000);

  const sinUsar = correr([['1', 1000]], [T('1', 1000)], { ...baseMapping(), tab2: {}, tab2Rows: [T('2', 50)] });
  assert('un Tabulado que no se pudo usar impide el verde', sinUsar.tier === 'warn', sinUsar.s);
}

// ── Un importe del Tabulado que no se puede leer no vale cero (D-184) ────────
{
  const { semaforoTierOf } = await import('./js/controls/semaforo.js');
  const T = (leg, precio) => ({ ID_EMPLEADO: leg, APELLIDO_NOMBRE: 'SANGUINETTI JAVIER', '1003-SUELDO': precio });
  const correr = (rep, tab) => {
    const res = runRendXEe(rep.map(([Legajo, CostoTotal]) => ({ Legajo, CostoTotal })), tab, baseMapping());
    const s = summarizeRendXEe(res);
    return { res, s, tier: semaforoTierOf(s) };
  };
  for (const v of ['S/D', '#N/A']) {
    const c = correr([['1', 100], ['2', 200]], [T('1', 100), T('1', v), T('2', 200)]);
    assert(`${v} en una de dos liquidaciones: el calculado no se conoce y queda sin comparar, en amarillo`,
      c.tier === 'warn' && c.s.unitsWithDiff === 0 && c.res.rows[0].calcTotal === null && c.res.rows[0].dif === null, c.s);
    assert('…y el titular lo dice', /1 legajo con un importe del Tabulado que no se puede leer/.test(c.s.headline), c.s.headline);
  }
  assert('la celda vacía sigue valiendo como "no hay importe": cierra', correr([['1', 100]], [T('1', 100), T('1', '')]).tier === 'ok');
  assert('si es el único empleado, no se comparó a nadie: «Sin controlar»', correr([['1', 100]], [T('1', 'S/D')]).tier === 'unchecked');
  assert('el que sólo está en el Tabulado con un importe ilegible no desaparece',
    correr([['2', 200]], [T('1', 'S/D'), T('2', 200)]).s.unitsWithDiff === 1);
}

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail > 0) process.exit(1);
