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

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail > 0) process.exit(1);
