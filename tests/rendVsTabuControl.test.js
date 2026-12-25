// rendVsTabuControl.test.js — Control 5: Rendimiento vs Tabulado
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/rendVsTabuControl.test.js
//
// Cubre el bug de severidad alta de la Fase 0 de la auditoría de escalabilidad
// (specs/auditoria-escalabilidad-2026-08.md #1): un centro de costo del
// Rendimiento que no aparece en el Tabulado producía `NaN` en vez de `null`, y
// como `Math.abs(NaN) > 0.01` es `false`, el control se pintaba en VERDE
// diciendo que todo cerraba. La tabla de Detalle disimulaba el bug (filtra con
// `Number.isFinite`) mientras el hero publicaba "Diferencia total de NaN".
//
// Cubre además el matching por nombre de CC sin acentos, que en este control
// es el camino principal cuando el cliente no mapea el código de CC — y que
// estaba sólo en su gemelo rendVsAsiento.js.
//
// rendVsTabu.js importa (transitivamente) módulos de UI que registran un
// listener a nivel de módulo — necesitan un `document` mínimo para importarse
// fuera del navegador. No se ejercita nada de esos módulos acá.
globalThis.document = { addEventListener: () => {} };

const { runRendVsTabu, summarizeRendVsTabu, buildFichasRendVsTabu } = await import('./js/controls/rendVsTabu.js');

let ok = 0, fail = 0;
function assert(desc, val) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc); fail++; }
}

// Mapping mínimo: sólo PRECIO tiene conceptos, para que las cuentas se sigan
// a mano. '1003' es una columna real del Tabulado en el config por defecto.
const MAPPING = {
  rend: {
    ccCodeColumn:  'CC',
    ccNameColumn:  'Nombre CC',
    precioColumn:  'Precio',
    estimuloColumn: 'Estimulo',
    cargasColumn:  'Cargas',
    provMesColumn: 'ProvMes',
    provCcssColumn: 'ProvCcss',
  },
  tab: { idCCColumn: 'ID_CC', ccColumn: 'N_CC' },
  conceptGrouping: {
    precio:   [{ code: '1003', sign: 1 }],
    estimulo: [],
    cargas:   [],
    provMes:  [],
    provCcss: [],
  },
};

const fila = (over = {}) => ({
  CC: '', 'Nombre CC': '', Precio: 0, Estimulo: 0, Cargas: 0, ProvMes: 0, ProvCcss: 0, ...over,
});

// ── 1) CC del Rendimiento que no existe en el Tabulado ───────────────────────
// El caso que producía NaN: `tab` es null y el optional chaining entrega
// `undefined`, que no es `null` y pasaba el guard viejo (`!==  null`).
{
  const rend = [
    fila({ CC: '0011', 'Nombre CC': 'Administracion', Precio: 1000 }),
    fila({ CC: '0099', 'Nombre CC': 'CC Fantasma',    Precio:  500 }),
  ];
  const tab = [
    { ID_CC: '11', N_CC: 'Administracion', '1003-SUELDO': 1000 },
  ];

  const res = runRendVsTabu(rend, tab, MAPPING);
  const fantasma = res.rows.find(r => r.ccCode === '0099');

  assert('el CC sin datos en el Tabulado se marca sinTabData', fantasma.sinTabData === true);

  const dKeys = ['dPrecio', 'dEstimulo', 'dCargas', 'dProvMes', 'dProvCcss', 'dTotal'];
  assert('NO reproduce el bug viejo: ninguna diferencia sale NaN',
    dKeys.every(k => !Number.isNaN(fantasma[k])));
  assert('un CC sin contraparte da diferencia null (no hay dato, no es un cero verificado)',
    dKeys.every(k => fantasma[k] === null));

  // El síntoma publicado: el total del hero se calcula con `?? 0`, que no cubre
  // NaN. Con `null` sí lo cubre, así que el número que se imprime es real.
  const totalDTotal = res.rows.reduce((s, r) => s + (r.dTotal ?? 0), 0);
  assert('el total de diferencias del hero es un número finito',
    Number.isFinite(totalDTotal) && totalDTotal === 0);

  // Y el semáforo: con NaN, `unitsWithDiff` daba 0 y el tile salía VERDE.
  const summary = summarizeRendVsTabu(res);
  assert('el resumen cuenta 2 centros de costo (unit: cc)',
    summary.unit === 'cc' && summary.unitsTotal === 2);
  assert('el resumen informa el CC sin datos en el Tabulado',
    summary.headline.includes('1 sin datos'));
  assert('diffTotalAmount es finito', Number.isFinite(summary.diffTotalAmount));
}

// ── 2) Una diferencia real se detecta y se cuenta ────────────────────────────
{
  const rend = [fila({ CC: '0011', 'Nombre CC': 'Administracion', Precio: 900 })];
  const tab  = [{ ID_CC: '11', N_CC: 'Administracion', '1003-SUELDO': 1000 }];

  const res = runRendVsTabu(rend, tab, MAPPING);
  assert('la diferencia se calcula Tab − Rend', res.rows[0].dPrecio === 100);
  assert('el summary la cuenta como diferencia de PRECIO', res.summary.difPrecio === 1);

  const summary = summarizeRendVsTabu(res);
  assert('el semáforo ve 1 de 1 CC con diferencia',
    summary.unitsWithDiff === 1 && summary.unitsTotal === 1);
}

// ── 3) Matching por nombre cuando el cliente no mapea el código de CC ────────
// El Tabulado escribe "Administración" con tilde y el Rendimiento no (o al
// revés). Su gemelo rendVsAsiento.js ya normalizaba acentos; este no.
{
  const rend = [fila({ CC: '', 'Nombre CC': 'Administracion', Precio: 1000 })];
  const tab  = [{ ID_CC: '', N_CC: 'Administración', '1003-SUELDO': 1000 }];

  const res = runRendVsTabu(rend, tab, MAPPING);
  assert('"Administración" matchea contra "Administracion" (acentos normalizados)',
    res.rows[0].sinTabData === false && res.rows[0].dPrecio === 0);
}

// ── 4) Consolidación: dos filas del Tabulado del mismo CC se SUMAN ───────────
// El Tabulado trae una fila por liquidación. Acá la unidad es el CC y no el
// legajo, pero la regla es la misma: sumar, no pisar (ver CLAUDE.md).
{
  const rend = [fila({ CC: '0011', 'Nombre CC': 'Administracion', Precio: 1500 })];
  const tab  = [
    { ID_CC: '11', N_CC: 'Administracion', '1003-SUELDO': 1000 },
    { ID_CC: '11', N_CC: 'Administracion', '1003-SUELDO':  500 },
  ];

  const res = runRendVsTabu(rend, tab, MAPPING);
  assert('las dos liquidaciones del mismo CC se suman (1000 + 500), no se pisan',
    res.rows[0].tPrecio === 1500 && res.rows[0].dPrecio === 0);
}

// ── 5) La fila "TOTAL GENERAL" del Rendimiento no entra al cruce ─────────────
{
  const rend = [
    fila({ CC: '0011', 'Nombre CC': 'Administracion', Precio: 1000 }),
    fila({ CC: '',     'Nombre CC': 'TOTAL GENERAL',  Precio: 1000 }),
  ];
  const tab = [{ ID_CC: '11', N_CC: 'Administracion', '1003-SUELDO': 1000 }];

  const res = runRendVsTabu(rend, tab, MAPPING);
  assert('la fila de totales no se cuenta como un centro de costo más',
    res.rows.length === 1 && res.summary.total === 1);
}

// ── 6) La columna sin título del Reporte (el código de CC) se puede elegir ───
// El Paso 2 y el parser la tienen que nombrar igual: si no, el código de CC
// elegido no se encuentra al leer las filas.
{
  const { nombrarColumnasSinTitulo } = await import('./js/parsers/rendimientoParser.js');
  const n = nombrarColumnasSinTitulo(['', 'CENTRO COSTO', '', 'PRECIO']);
  assert('las columnas sin título se nombran como las nombra sheet_to_json',
    n.join('|') === '__EMPTY|CENTRO COSTO|__EMPTY_1|PRECIO');
}

// ── FAL (concepto 6097), D-126 ───────────────────────────────────────────────
{
  const conFal = { ...MAPPING, rend: { ...MAPPING.rend, falColumn: 'FAL' } };
  const tab  = [{ ID_CC: '11', N_CC: 'Administracion', '1003-SUELDO': 1000, '6097-FAL': 7 },
                { ID_CC: '11', N_CC: 'Administracion', '1003-SUELDO': 500,  '6097-FAL': 3 }];
  const rend = [fila({ CC: '0011', 'Nombre CC': 'Administracion', Precio: 1500, FAL: 10 })];

  // La agrupación de MAPPING se guardó antes de FAL: no trae la categoría.
  const res = runRendVsTabu(rend, tab, conFal);
  const r = res.rows[0];
  assert('FAL suma el 6097 de las dos liquidaciones y cierra contra el reporte',
    r.tFal === 10 && r.rFal === 10 && r.dFal === 0);
  assert('FAL entra en COSTO TOTAL de los dos lados', r.tTotal === 1510 && r.rTotal === 1510 && r.dTotal === 0);
  assert('con la columna indicada no hay avisos', res.avisos.length === 0);

  const enCargas = { ...conFal, conceptGrouping: { ...MAPPING.conceptGrouping, cargas: [{ code: '6097', sign: 1 }] } };
  const r2 = runRendVsTabu(rend, tab, enCargas).rows[0];
  assert('un 6097 guardado en otro grupo antes de FAL no se cuenta dos veces',
    r2.tCargas === 0 && r2.tFal === 10 && r2.dTotal === 0);

  const sinColumna = runRendVsTabu([fila({ CC: '0011', 'Nombre CC': 'Administracion', Precio: 1500 })], tab, MAPPING);
  assert('Tabulado con FAL y reporte sin la columna: dFal null, no 0', sinColumna.rows[0].dFal === null);
  assert('y se avisa', sinColumna.avisos.length === 1 && /FAL/.test(sinColumna.avisos[0]));
  const s = summarizeRendVsTabu(sinColumna);
  assert('y el semáforo no puede quedar en verde', s.status === 'warning' && s.semaforoFloor === 'warn');

  const celdaVacia = runRendVsTabu([fila({ CC: '0011', 'Nombre CC': 'Administracion', Precio: 1500, FAL: '' })], tab, conFal);
  assert('columna indicada con la celda vacía: avisa y no queda en verde',
    celdaVacia.avisos.length === 1 && summarizeRendVsTabu(celdaVacia).semaforoFloor === 'warn');
  const fichaVacia = buildFichasRendVsTabu(celdaVacia)[0];
  assert('y la ficha no dice que cierra',
    fichaVacia.body.conclusion.tone === 'warn' && /FAL/.test(fichaVacia.context[0]));

  const viejo = runRendVsTabu([fila({ CC: '0011', 'Nombre CC': 'Administracion', Precio: 1500 })],
    tab.map(({ '6097-FAL': _fal, ...resto }) => resto), MAPPING);
  const sv = summarizeRendVsTabu(viejo);
  assert('un mes sin FAL de ningún lado sigue en verde y sin avisos',
    viejo.avisos.length === 0 && sv.status === 'success' && sv.semaforoFloor === null);
}

// ── RETIROS (9200 + 9205) con el Tabulado de la otra empresa, D-127 ──────────
{
  const base = { ...MAPPING, rend: { ...MAPPING.rend, retirosColumn: 'Retiros' } };
  const con03 = { ...base, tab2: { idCCColumn: 'CC03', ccColumn: 'NOM03' }, tab2Rows: [
    { CC03: '11', NOM03: 'Administracion', '9205-RETIRO': 800, '9200-APOYO_FINAN': 200 },
    { CC03: '34', NOM03: 'Servicios Legales', '9205-RETIRO': 500, '9200-APOYO_FINAN': 0 },
  ] };
  const tab  = [{ ID_CC: '11', N_CC: 'Administracion', '1003-SUELDO': 1500 }];
  const rend = [
    fila({ CC: '0011', 'Nombre CC': 'Administracion', Precio: 1500, Retiros: 1000 }),
    fila({ CC: '0034', 'Nombre CC': 'Servicios Legales', Retiros: 500 }),
  ];

  const res = runRendVsTabu(rend, tab, con03);
  const [admin, legales] = res.rows;
  assert('RETIROS junta el Tabulado de la otra empresa y cierra contra el reporte',
    res.tabulados === 2 && admin.tRetiros === 1000 && admin.dRetiros === 0);
  assert('RETIROS entra en COSTO TOTAL de los dos lados',
    admin.tTotal === 2500 && admin.rTotal === 2500 && admin.dTotal === 0);
  assert('un CC que sólo está en la otra empresa también se compara',
    legales.sinTabData === false && legales.dTotal === 0);
  assert('sin avisos', res.avisos.length === 0);

  const sin03 = runRendVsTabu(rend, tab, base);
  assert('sin el Tabulado de la otra empresa, RETIROS y el total quedan sin comparar, no como diferencia',
    sin03.rows[0].dRetiros === null && sin03.rows[0].dTotal === null && sin03.summary.difRetiros === 0);
  assert('y el CC que sólo está en la otra empresa sale sin datos', sin03.rows[1].sinTabData === true);
  const s = summarizeRendVsTabu(sin03);
  assert('avisa y no queda en verde',
    sin03.avisos.length === 1 && /otra empresa/.test(sin03.avisos[0]) && s.semaforoFloor === 'warn');
  assert('la ficha lo dice', /RETIROS/.test(buildFichasRendVsTabu(sin03)[0].context[0]));

  const solo03 = runRendVsTabu([rend[1]], tab, base);
  assert('un CC sólo de la otra empresa, sin su Tabulado, también avisa y no queda en verde',
    solo03.avisos.length === 1 && summarizeRendVsTabu(solo03).semaforoFloor === 'warn');

  const porNombre = runRendVsTabu(rend, tab, { ...con03, tab2: { ccColumn: 'NOM03' } });
  assert('si la otra empresa trae sólo el nombre del CC, se suma al mismo CC',
    porNombre.rows[0].dRetiros === 0 && porNombre.rows[0].dPrecio === 0 && porNombre.rows[0].dTotal === 0);
  const principalPorNombre = runRendVsTabu(rend, tab, { ...con03, tab: { ccColumn: 'N_CC' } });
  assert('y al revés (el principal sólo por nombre)',
    principalPorNombre.rows[0].dPrecio === 0 && principalPorNombre.rows[0].dRetiros === 0);

  const equivocado = runRendVsTabu(rend, tab, { ...con03, tab2Rows: [{ CC03: '11', NOM03: 'Administracion', '7777-OTRO': 1 }] });
  assert('un Tabulado de la otra empresa sin ningún concepto se avisa',
    equivocado.avisos.some(a => /ningún concepto/.test(a)));

  const sinCc = runRendVsTabu(rend, tab, { ...con03, tab2: {} });
  assert('el Tabulado de la otra empresa sin columna de CC queda afuera y se avisa',
    sinCc.tabulados === 1 && sinCc.avisos.some(a => /columna de centro de costo/.test(a)));
}

// ── El verde sólo si de verdad se comparó (REN-3 a REN-6) ───────────────────
{
  const { semaforoTierOf } = await import('./js/controls/semaforo.js');
  const { withTolerance } = await import('./js/controls/tolerance.js');
  const T = (cc, nombre, precio, extra = {}) => ({ ID_CC: cc, N_CC: nombre, '1003-SUELDO': precio, ...extra });
  const R = (cc, nombre, precio, extra = {}) => fila({ CC: cc, 'Nombre CC': nombre, Precio: precio, ...extra });
  const correr = (rend, tab, m = MAPPING) => {
    const res = runRendVsTabu(rend, tab, m);
    const s = summarizeRendVsTabu(res);
    return { res, s, tier: semaforoTierOf(s) };
  };

  // Un centro del reporte que falta en el Tabulado.
  const falta = correr([R('1', 'Administracion', 1000), R('2', 'Ventas', 500)], [T('1', 'Administracion', 1000)]);
  assert('un centro que falta en el Tabulado cuenta como diferencia (1 de 2) y no sale en verde',
    falta.s.unitsWithDiff === 1 && falta.s.unitsTotal === 2 && falta.tier === 'error');
  assert('y su clave viaja a la vista de varios controles, sin importe',
    falta.s.resumen.unitKeys.length === 1 && falta.s.resumen.unitKeys[0].amount === null);
  assert('un centro del reporte en cero que falta en el Tabulado no es diferencia',
    correr([R('1', 'Administracion', 1000), R('2', 'Ventas', 0)], [T('1', 'Administracion', 1000)]).tier === 'ok');
  withTolerance(100, () => {
    assert('ni uno por debajo del monto de diferencia del cliente',
      correr([R('1', 'Administracion', 1000), R('2', 'Ventas', 80)], [T('1', 'Administracion', 1000)]).tier === 'ok');
  });

  // Un centro liquidado que falta en el reporte: antes no se mencionaba.
  const olvidado = correr([R('1', 'Administracion', 1000)],
    [T('1', 'Administracion', 1000), T('2', 'Ventas', 5000), T('3', 'Deposito', 0)]);
  const ventas = olvidado.res.rows.find(r => r.ccName === 'Ventas');
  assert('un centro del Tabulado que falta en el Rendimiento se lista, con el lado del reporte vacío',
    ventas?.soloEnTab === true && ventas.ccCode === '2' && ventas.tTotal === 5000 && ventas.rTotal === null && ventas.dTotal === null);
  assert('cuenta como diferencia; el que está en cero ni se lista',
    olvidado.s.unitsWithDiff === 1 && olvidado.s.unitsTotal === 2 && olvidado.tier === 'error'
    && olvidado.s.headline.includes('1 sólo en el Tabulado'));
  assert('el puente suma el archivo entero y lo informa aparte',
    olvidado.res.bridge.steps[2].amount === 6000 && olvidado.res.bridge.uncompared.amount === 5000
    && olvidado.res.bridge.uncompared.label.includes('1 centro de costo sólo en el Tabulado'));
  const ficha = buildFichasRendVsTabu(olvidado.res).find(f => f.name === 'Ventas');
  assert('la ficha dice de qué lado falta',
    ficha.estado === 'conDif' && ficha.badge.text === 'Falta en el Rendimiento' && /no está en el Reporte/.test(ficha.body.conclusion.title));

  // Ningún centro en común: es otro archivo, no una nómina entera con diferencia.
  const otro = correr([R('1', 'Administracion', 1000)], [T('90', 'Zeta', 999)]);
  assert('si no coincide ningún centro sale «Sin controlar», ni verde ni rojo, y dice qué revisar',
    otro.tier === 'unchecked' && otro.s.unitsWithDiff === 0 && /Ningún centro de costo/.test(otro.s.headline));
  assert('y en el Detalle ninguno figura como diferencia',
    buildFichasRendVsTabu(otro.res).every(f => f.estado === 'sinComparar'));

  // Una columna que el reporte no trae, o trae con otro nombre.
  const { cargasColumn: _c, ...sinCargas } = MAPPING.rend;
  const conCargas = { ...MAPPING, conceptGrouping: { ...MAPPING.conceptGrouping, cargas: [{ code: '6050', sign: 1 }] } };
  const tabCargas = [T('1', 'Administracion', 1000, { '6050-CARGA': 300 })];
  const sinCol = correr([R('1', 'Administracion', 1000)], tabCargas, { ...conCargas, rend: sinCargas });
  assert('cargas sin columna indicada: aviso y amarillo',
    sinCol.tier === 'warn' && sinCol.res.avisos.some(a => /CARGAS SOCIALES/.test(a)) && sinCol.s.unitsWithDiff === 0);
  assert('y el COSTO TOTAL queda sin comparar, no como diferencia de 300',
    sinCol.res.rows[0].dTotal === null && sinCol.res.summary.difTotal === 0);
  const vacia = correr([R('1', 'Administracion', 1000, { Cargas: '#N/A' })], tabCargas, conCargas);
  assert('con la columna indicada y la celda ilegible, también',
    vacia.tier === 'warn' && vacia.res.avisos.some(a => /no se puede leer/.test(a)));
  assert('sin columna de cargas y sin cargas en el Tabulado no hay aviso',
    correr([R('1', 'Administracion', 1000)], [T('1', 'Administracion', 1000)], { ...conCargas, rend: sinCargas }).tier === 'ok');

  // El puente del Resumen dice la misma diferencia que la Δ acumulada, aunque al centro le falte una categoría.
  const parcial = correr([R('1', 'Administracion', 900), R('2', 'Ventas', 500)],
    [...tabCargas, T('2', 'Ventas', 510)], { ...conCargas, rend: sinCargas });
  const puente = parcial.res.bridge;
  assert('el puente suma lo que sí se comparó del centro con una categoría sin comparar: 100 + 10',
    puente.steps[1].amount === 110 && puente.steps[1].amount === parcial.s.resumen.diffSigned.over.amount);
  assert('…y aparte va sólo el importe de esa categoría, no el centro entero',
    puente.uncompared.amount === 300 && /1 centro de costo con categorías sin comparar/.test(puente.uncompared.label));

  // COSTO TOTAL del reporte contra la suma de sus columnas.
  const conTotal = { ...MAPPING, rend: { ...MAPPING.rend, costoTotalColumn: 'CT', retirosColumn: 'Retiros', falColumn: 'FAL' } };
  const tabOk = [T('1', 'Administracion', 1000)];
  assert('si el COSTO TOTAL es la suma de las columnas (con redondeo) no se dice nada',
    correr([R('1', 'Administracion', 1000, { CT: 1000.04 })], tabOk, conTotal).res.notas.length === 0);
  const noSuma = correr([R('1', 'Administracion', 1000, { CT: 1500 })], tabOk, conTotal);
  assert('si no lo es, se informa el importe sin cambiar el color',
    noSuma.res.notas.length === 1 && /500,00/.test(noSuma.res.notas[0]) && noSuma.res.avisos.length === 0 && noSuma.tier === 'ok');
  const sinLeer = correr([R('1', 'Administracion', 1000, { CT: 1500 })], tabOk,
    { ...conTotal, rend: { ...conTotal.rend, cargasColumn: undefined } });
  assert('aunque falte indicar una columna, sigue siendo una nota: ni cambia el color ni culpa a esa columna',
    sinLeer.tier === 'ok' && sinLeer.res.avisos.length === 0
    && sinLeer.res.notas.length === 1 && !/CARGAS SOCIALES/.test(sinLeer.res.notas[0]));

  // Filas del Tabulado sin centro de costo: antes se perdían sin decir nada.
  const conLegajo = { ...MAPPING, tab: { ...MAPPING.tab, empleadoColumn: 'LEG' } };
  const perdidas = correr([R('1', 'Administracion', 1000)],
    [{ LEG: '1', ...T('1', 'Administracion', 1000) }, { LEG: '2', ...T('', '', 500000) }, { LEG: '3', ...T(null, null, 350000) },
      { LEG: '4', ...T('', '', 0) }], conLegajo);
  assert('filas con legajo e importe y sin centro de costo: amarillo, con cuántas son y por cuánto',
    perdidas.tier === 'warn' && perdidas.s.unitsWithDiff === 0 && perdidas.res.avisos.length === 1
    && /2 filas de empleados sin centro de costo/.test(perdidas.res.avisos[0]) && /850\.000,00/.test(perdidas.res.avisos[0]));
  assert('y el titular lo dice', /2 filas del Tabulado sin centro de costo por 850\.000,00/.test(perdidas.s.headline));
  assert('la fila de total al pie no cuenta, traiga o no el rótulo en la columna del legajo',
    correr([R('1', 'Administracion', 1000)], [{ LEG: '1', ...T('1', 'Administracion', 1000) },
      { LEG: null, ...T('', '', 1000) }, { LEG: 'TOTAL GENERAL', ...T('', '', 1000) }], conLegajo).tier === 'ok');

  // El mismo centro, a veces con código y a veces sólo con nombre, en cualquier orden.
  const filas = [T('', 'Legales', 1000), T('5', 'Legales', 1000), T('5', 'Legales', 1000), T('5', '', 1000)];
  const ordenes = [filas, [...filas].reverse(), [filas[3], filas[0], filas[1], filas[2]]];
  assert('el centro con y sin código se suma entero, vengan las filas en el orden que vengan',
    ordenes.every(o => { const { res } = correr([R('5', 'Legales', 4000)], o); return res.rows.length === 1 && res.rows[0].dPrecio === 0; }));

  // El centro abierto en más de un renglón del Reporte de Rendimiento.
  const tab3 = [T('3', 'Administración', 1000), T('3', 'Administración', 2000), T('8', 'Patentes', 5000)];
  const dos = correr([R('3', 'Administración', 1000), R('8', 'Patentes', 5000), R('3', 'Administración', 2000)], tab3);
  assert('un centro en dos renglones del reporte se suma antes de comparar: 1.000 + 2.000 contra 3.000 cierra',
    dos.tier === 'ok' && dos.s.unitsTotal === 2 && dos.res.rows[0].rPrecio === 3000 && dos.res.rows[0].dTotal === 0);
  assert('y se dice', dos.res.notas.some(t => /1 centro de costo viene en más de un renglón/.test(t)));
  assert('también si el segundo renglón no trae código, con otra grafía y en cualquier orden',
    [[R('3', 'Administración', 1000), R('', 'ADMINISTRACION', 2000)], [R('', 'ADMINISTRACION', 2000), R('0003', 'Administración', 1000)]]
      .every(rs => { const c = correr([...rs, R('8', 'Patentes', 5000)], tab3); return c.tier === 'ok' && c.res.rows.length === 2 && c.res.rows[0].ccCode !== ''; }));
  const noEsta = correr([R('8', 'Patentes', 5000), R('4', 'Legales', 10), R('4', 'Legales', 20)], tab3.slice(2));
  assert('si el centro no está en el Tabulado, también es uno solo', noEsta.s.unitsWithDiff === 1 && noEsta.res.rows[1].rPrecio === 30);
  assert('dos códigos distintos con el mismo nombre siguen siendo dos centros',
    correr([R('3', 'Deposito', 1), R('4', 'Deposito', 2)], [T('3', 'Deposito', 1), T('4', 'Deposito', 2)]).res.rows.length === 2);
  const mitad = correr([R('3', 'Administración', 1000), R('3', 'Administración', '#N/A'), R('8', 'Patentes', 5000)], tab3);
  assert('si uno de los renglones no se puede leer, la categoría queda sin comparar y no como diferencia',
    mitad.tier === 'warn' && mitad.s.unitsWithDiff === 0 && mitad.res.rows[0].dPrecio === null);
  assert('un solo renglón por centro: ninguna nota', !correr([R('8', 'Patentes', 5000)], tab3.slice(2)).res.notas.length);

  // Una corrida guardada antes de este cambio.
  const vieja = correr([R('1', 'Administracion', 1000)], tabOk).res;
  delete vieja.notas; delete vieja.sinCentro; delete vieja.summary.soloEnTab;
  assert('una corrida guardada antes se vuelve a resumir igual', semaforoTierOf(summarizeRendVsTabu(vieja)) === 'ok');
}

// ── Un importe del Tabulado que no se puede leer no vale cero (D-184) ────────
{
  const { semaforoTierOf } = await import('./js/controls/semaforo.js');
  const correr = (rend, tab, m = MAPPING) => {
    const res = runRendVsTabu(rend, tab, m);
    const s = summarizeRendVsTabu(res);
    return { res, s, tier: semaforoTierOf(s) };
  };
  const R = (cc, nombre, precio) => fila({ CC: cc, 'Nombre CC': nombre, Precio: precio });
  const T = (cc, nombre, v) => ({ ID_CC: cc, N_CC: nombre, '1003-SUELDO': v });
  for (const v of ['S/D', '#N/A']) {
    // El reporte trae justo la suma sin esa fila: antes cerraba en verde.
    const c = correr([R('1', 'Ventas', 100), R('2', 'Legales', 200)], [T('1', 'Ventas', 100), T('1', 'Ventas', v), T('2', 'Legales', 200)]);
    const f = c.res.rows[0];
    assert(`${v} en un concepto: la categoría y el COSTO TOTAL quedan sin comparar, en amarillo`,
      c.tier === 'warn' && c.s.unitsWithDiff === 0 && f.tPrecio === null && f.dPrecio === null && f.tTotal === null && f.dTotal === null);
    assert('…y el aviso nombra la columna y lo que dice la celda',
      c.res.avisos.some(a => a.includes('1003-SUELDO') && a.includes(v)));
  }
  assert('la celda vacía sigue valiendo como "no hay importe": cierra',
    correr([R('1', 'Ventas', 100)], [T('1', 'Ventas', 100), T('1', 'Ventas', '')]).tier === 'ok');
  const solo = correr([R('2', 'Legales', 200)], [T('1', 'Ventas', 'S/D'), T('2', 'Legales', 200)]);
  assert('el centro que sólo está en el Tabulado con un importe ilegible no desaparece',
    solo.res.rows.length === 2 && solo.tier !== 'ok');
  const soloRep = correr([R('1', 'Ventas', 'S/D'), R('2', 'Legales', 200)], [T('2', 'Legales', 200)]);
  assert('…ni el que sólo está en el reporte', soloRep.tier !== 'ok' && soloRep.s.unitsWithDiff === 1);

  // El puente del Resumen: con un importe ilegible entra lo que sí se leyó, y lo del centro de un solo lado se nombra aparte.
  const DOS = { ...MAPPING, conceptGrouping: { ...MAPPING.conceptGrouping, estimulo: [{ code: '1004', sign: 1 }] } };
  const RE = (cc, nombre, precio, est) => ({ ...R(cc, nombre, precio), Estimulo: est });
  const TE = (cc, nombre, precio, est) => ({ ...T(cc, nombre, precio), '1004-EST': est });
  const enLosDos = correr([RE('1', 'Ventas', 900, 'S/D')], [TE('1', 'Ventas', 1000, 300)], DOS).res.bridge;
  assert('puente con un importe ilegible en el reporte: 900 + 100 comparado + 300 sin comparar = 1.300',
    enLosDos.steps.map(x => x.amount).join() === '900,100,1300' && enLosDos.uncompared.amount === 300);
  const deUnLado = correr([RE('1', 'Ventas', 900, 'S/D'), RE('2', 'Legales', 200, 0)], [TE('2', 'Legales', 200, 0)], DOS).res.bridge;
  assert('…y si el centro está de un solo lado, lo que se leyó va aparte: 1.100 = 200 + 900',
    deUnLado.steps.map(x => x.amount).join() === '1100,0,200' && deUnLado.uncompared.amount === 900);
  assert('el COSTO TOTAL del reporte tampoco se muestra a medias', correr([{ ...R('1', 'Ventas', 'S/D'), Cargas: 10 }], [T('1', 'Ventas', 5)]).res.rows[0].rTotal === null);
}

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail > 0) process.exit(1);
