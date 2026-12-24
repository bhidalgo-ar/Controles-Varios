// vistasPropias.test.js — De dónde sale la diferencia, los centros que se compensan y por qué no cierra un asiento (D-160).
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/vistasPropias.test.js
// Datos 100% inventados.

globalThis.document = { addEventListener: () => {} };

const { partesDeLaDiferencia, grillaDeCentros, pistasDelAsiento, calendarioDe, franjaDeVariacion, marcadosConCorte } = await import('./js/controls/vistasPropias.js');
const { motivosDe } = await import('./js/controls/motivos.js');
const { runRendVsTabu, summarizeRendVsTabu } = await import('./js/controls/rendVsTabu.js');
const { escaleraHtml, vistaPropiaDe } = await import('./js/ui/vistasPropias.js');

let ok = 0, fail = 0;
function assert(desc, val, detalle) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc, detalle !== undefined ? `\n    ${JSON.stringify(detalle)}` : ''); fail++; }
}
const iguales = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const suma = (d) => Math.round(d.partes.reduce((s, p) => s + p.amount, 0) * 100) / 100;

// ── De dónde sale la diferencia ──────────────────────────────────────────────
{
  const rows = [
    { residuo: 100, explicado: 500, cascada: [{ label: 'Licencia', efecto: 700 }, { label: 'Feriado', efecto: -200 }] },
    { residuo: -30, explicado: 300, cascada: [{ label: 'Licencia', efecto: 300 }] },
    { residuo: null, explicado: 999, cascada: [{ label: 'Licencia', efecto: 999 }] },
  ];
  const d = partesDeLaDiferencia('control_netos', { rows }, { steps: [{}] }, null);
  assert('Control de Netos: abre lo explicado por concepto y deja lo sin explicar al final, sin los que no se compararon',
    iguales(d, { total: 870, partes: [{ label: 'Licencia', amount: 1000 }, { label: 'Feriado', amount: -200 }, { label: 'Sin explicar', amount: 70, tono: 'error' }] }), d);
  rows[0].cascada.pop();
  assert('si los conceptos no suman lo explicado, no se dibuja', partesDeLaDiferencia('control_netos', { rows }, { steps: [{}] }, null) === null);
}
{
  const c = (concepto, a, b) => ({ key: '1', id: '1', concepto, a, b });
  const puente = (x) => ({ steps: [{ amount: 0 }, { amount: x }, { amount: 0 }] });
  const grupo = (...casos) => ({ motivos: [], sueltos: casos });
  const d = partesDeLaDiferencia('brutos', {}, puente(300.5), grupo(c('Básico', 500, 100), c('Premio', 0, 100), c('Premio', null, 80)));
  assert('un cruce se abre por concepto; lo que está de un solo lado no entra y los centavos se nombran',
    d.partes.length === 3 && suma(d) === 300.5 && d.partes[2].label === 'Diferencias dentro del margen', d);
  const alta = partesDeLaDiferencia('variaciones_sueldos', {}, puente(1309), grupo(c('Básico', 1500, 100), c('Premio', 0, 100), { ...c('Básico', 9, null), dif: 9 }));
  assert('un alta no se hace pasar por margen: va en su renglón', alta.partes.at(-1).label === 'Con importe de un solo lado' && alta.partes.at(-1).amount === 9 && suma(alta) === 1309, alta);
  assert('si lo de un solo lado no cierra ni sumándolo ni sin sumarlo, no se dibuja',
    partesDeLaDiferencia('rend_vs_tabu', {}, puente(1305), grupo(c('Básico', 1500, 100), c('Premio', 0, 100), { ...c('Básico', 9, null), dif: 9 })) === null);
  assert('si falta plata por nombrar, no se dibuja', partesDeLaDiferencia('brutos', {}, puente(900), grupo(c('Básico', 500, 100), c('Premio', 0, 100))) === null);
  assert('con un solo concepto no hay nada que abrir', partesDeLaDiferencia('brutos', {}, puente(400), grupo(c('Básico', 500, 100))) === null);
  const muchos = partesDeLaDiferencia('brutos', {}, puente(550), grupo(...[...Array(10).keys()].map(i => c(`C${i}`, (i + 1) * 10, 0))));
  assert('con muchos conceptos, los chicos van juntos y sigue cerrando', muchos.partes.length === 6 && muchos.partes[5].label === 'Otros 5 conceptos' && suma(muchos) === 550, muchos);
}

// ── Centros de costo, con el control de verdad ───────────────────────────────
{
  const mapping = {
    rend: { ccCodeColumn: 'CC', ccNameColumn: 'Nombre CC', precioColumn: 'Precio', estimuloColumn: 'E', cargasColumn: 'Cargas', provMesColumn: 'P', provCcssColumn: 'Q' },
    tab: { idCCColumn: 'ID_CC', ccColumn: 'N_CC' },
    conceptGrouping: { precio: [{ code: '1003', sign: 1 }], estimulo: [], cargas: [{ code: '6050', sign: 1 }], provMes: [], provCcss: [] },
  };
  const rend = [['1', 'Prensa', 1000, 200], ['2', 'Sede social', 5000, 900], ['3', 'Socios', 700, 90], ['4', 'Utilería', 300, 50]]
    .map(([CC, n, Precio, Cargas]) => ({ CC, 'Nombre CC': n, Precio, Cargas }));
  const tab = [['1', 'Prensa', 1612, 200], ['2', 'Sede social', 4388, 900], ['3', 'Socios', 700, 90], ['4', 'Utilería', 340, 10]]
    .map(([ID_CC, N_CC, s, c]) => ({ ID_CC, N_CC, '1003-SUELDO': s, '6050-CARGA': c }));
  const res = runRendVsTabu(rend, tab, mapping), s = summarizeRendVsTabu(res);
  const g = grillaDeCentros('rend_vs_tabu', res, motivosDe('rend_vs_tabu', res, s));
  assert('la grilla trae sólo los centros con diferencia', iguales(g.centros.map(c => c.nombre), ['Prensa', 'Sede social', 'Utilería']), g.centros);
  assert('avisa el par entre centros y el par entre categorías', iguales(g.pares.map(p => [p.tipo, p.a.nombre, p.b.nombre, p.a.dif]),
    [['centro', 'Prensa', 'Sede social', 612], ['categoria', 'Utilería', 'Utilería', 40]]), g.pares);
  const html = {}; vistaPropiaDe('rend_vs_tabu', res, motivosDe('rend_vs_tabu', res, s))({ set innerHTML(v) { html.v = v; }, addEventListener() {} }, {});
  const [prensa] = g.centros;
  assert('una categoría sin diferencia dice «cierra» sólo si se comparó', g.valor(prensa.key, 'Cargas SS').estado === 'cierra', g.valor(prensa.key, 'Cargas SS'));
  const conHueco = { ...res, rows: res.rows.map(r => (r.ccName === 'Prensa' ? { ...r, rCargas: null, dCargas: null } : r)) };
  assert('con un lado vacío dice «sin comparar», no «cierra»', grillaDeCentros('rend_vs_tabu', conHueco, motivosDe('rend_vs_tabu', res, s)).valor(prensa.key, 'Cargas SS').estado === 'sin comparar');
  {
    const cc = (key, nombre, dif) => ({ key, id: key, nombre, concepto: 'Precio', a: 500 + dif, b: 500 });
    const de = (...casos) => grillaDeCentros('rend_vs_tabu', { rows: [] }, { motivos: [], sueltos: casos });
    assert('si hay dos centros a los que les falta lo mismo, no elige uno', de(cc('1', 'A', 100), cc('2', 'B', -100), cc('3', 'C', -100)).pares.length === 0);
    assert('dos centavos que se anulan no son un par', de(cc('1', 'A', 0.02), cc('2', 'B', -0.02)).pares.length === 0);
    const x = de(cc('1', 'Prensa', 100), cc('2', 'Prensa', -100), { key: '9', id: '9', nombre: 'Z', caso: 'falta' });
    assert('dos centros con el mismo nombre se distinguen por el código, y cuenta los que están en un solo archivo',
      iguales(x.centros.map(c => c.nombre), ['Prensa (1)', 'Prensa (2)']) && x.pares[0].a.nombre === 'Prensa (1)' && x.deUnArchivo === 1, x);
  }
  assert('la frase dice qué mirar', /lo que hay de más en Prensa \(\+612,00\) es lo que falta en Sede social \(-612,00\)/.test(html.v), html.v);
}

// ── Las tres pruebas del asiento ─────────────────────────────────────────────
{
  const asiento = (...ls) => ({ filas: ls.map(([cuenta, debe, haber, conceptos = []]) => ({ cuenta, nombre_cuenta: '', c_costo: '', debe, haber, conceptos })) });
  const p = (...ls) => pistasDelAsiento('piano_asiento', asiento(...ls));
  assert('si cierra no hay nada que decir', p(['1', 100, 0], ['2', 0, 100]) === null);

  const falta = p(['1', 1240, 0], ['2', 96, 0], ['3', 0, 1240]);
  assert('el importe exacto está del lado que sobra', falta.dif === 96 && falta.mayor === 'debe' && iguales(falta.exacto.map(x => x.nombre), ['2']) && falta.mitad.length === 0, falta);

  const concepto = p(['1', 1000, 0, [{ nro: '10', concepto: 'SUELDO', debe: 900, haber: 0 }, { nro: '77', concepto: 'SAC', debe: 100, haber: 0 }]],
    ['2', 0, 900, [{ nro: '10', concepto: 'SUELDO', debe: 0, haber: 900 }]]);
  assert('la contrapartida que falta se busca también por concepto', iguales(concepto.exacto.map(x => [x.que, x.nombre]), [['concepto', '77 SAC']]), concepto.exacto);

  const unSolo = p(['1', 1000, 0], ['2', 96, 0, [{ nro: '7', concepto: 'SAC', debe: 96, haber: 0 }]], ['3', 0, 1000]);
  assert('una cuenta con un solo concepto se nombra una vez', iguales(unSolo.exacto.map(x => x.que), ['cuenta']), unSolo.exacto);
  const desg = { asiento: { filas: [{ cuenta: '1', neto_debe: 100, neto_haber: 0, conceptos: [{ nro: '7', concepto: 'HORAS', debe: 100, haber: 0 }] }, { cuenta: '2', neto_debe: 40, neto_haber: 0, conceptos: [] }, { cuenta: '3', neto_debe: 0, neto_haber: 40, conceptos: [] }] } };
  assert('contabilidad desglosada: no busca por concepto, porque su contrapartida va dentro del neto', pistasDelAsiento('conta_desglosada', desg).exacto.every(x => x.que === 'cuenta'));

  const lado = p(['1', 1000, 0], ['2', 24.5, 0], ['3', 0, 975.5]);
  assert('la mitad: una línea del lado equivocado', lado.dif === 49 && iguales(lado.mitad.map(x => x.nombre), ['2']), lado);

  const dig = p(['1', 310000, 0], ['2', 0, 301000]);
  assert('dos dígitos cambiados: dice cuál y con cuánto cierra', dig.exacto.length === 0
    && iguales(dig.digitos.map(x => [x.nombre, x.importe, x.seria]), [['1', 310000, 301000], ['2', 301000, 310000]]), dig.digitos);
  assert('un control que no guarda las líneas no dice nada', pistasDelAsiento('reporte_oxbow', { filas: [] }) === null);
}

// ── Períodos y fechas ────────────────────────────────────────────────────────
{
  const f = franjaDeVariacion({ umbralPct: '12,5', mesAnterior: '2026-10', filas: [
    { legajo: '1', varHabPct: 12.5, varPct: 80 }, { legajo: '2', varHabPct: null, varPct: -40, alerta: true }, { legajo: '3', varHabPct: 1, varPct: 1, anticipoSinPagar: 500, alerta: true },
    { legajo: '4', varHabPct: null, varPct: null, alerta: true }, { legajo: '5', baja: true, varHabPct: null, varPct: null, alerta: false }] });
  assert('franja: manda la variación habitual, el corte es "más de", y el anticipo sin pagar se mira igual',
    f.corte === 12.5 && iguales(marcadosConCorte(f, 12.5).map(p => p.id), ['2', '3']) && iguales(marcadosConCorte(f, 10).map(p => p.id), ['1', '2', '3']) && f.sinAnterior === 1 && f.sinAnteriorMarcados === 1 && f.egresos === 1, f);
  assert('franja: si no da los mismos que marcó el control (una corrida vieja), no se dibuja',
    franjaDeVariacion({ umbralPct: '20', filas: [{ legajo: '1', varPct: 30, varHabPct: 0, alerta: true }] }) === null);
  assert('franja: con un corte por empresa no se ofrece cambiarlo acá', franjaDeVariacion({ umbralPct: '10 / 15', filas: [{ legajo: '1', varPct: 3 }] }).cortePorEmpresa);

  const c = calendarioDe('acreditaciones_reporte', { listas: [{ fecha: '2026-12-25', label: 'Mensual', empresa: '', count: 30, total: 100 }, { fecha: '2026-12-31', label: 'Mensual', count: 2, total: 5 }],
    sinAsignar: [{ listado: '7', count: 4, total: 9 }] });
  const [dic] = c.meses;
  assert('calendario: diciembre de 2026 empieza martes y tiene 31 días', c.meses.length === 1 && dic.blancos === 1 && dic.dias.length === 31);
  assert('calendario: avisa lo que cae en feriado fijo, y lo que no tiene fecha queda nombrado', c.enDiaNoHabil === 30 && dic.dias[24].feriado && c.sinFecha[0].que === 'Sin fecha: 7' && c.sinFecha[0].n === 4, c.sinFecha);
  const raras = calendarioDe('acreditaciones_reporte', { listas: [{ fecha: '2026-11-30', label: 'A', count: 1 }, { fecha: '2026-11-31', label: 'B', count: 2 }, { fecha: '2026-25-12', label: 'C', count: 3 }] });
  assert('calendario: una fecha que no existe queda nombrada y no arma un mes', raras.meses.length === 1 && iguales(raras.sinFecha.map(e => e.n), [2, 3]) && /2026-11-31 que no existe/.test(raras.sinFecha[0].que), raras.sinFecha);
  const paga = calendarioDe('m4p_acreditacion', { filas: [{ legajo: '', pago: '2026-11-15', alerta: true }, { legajo: '1', pago: '2026-11-15', alerta: true }] });
  assert('calendario: lo que es del archivo entero no se cuenta como un legajo', iguales(paga.meses[0].dias[14].eventos.map(e => [e.que, e.ids.length]), [['Observación del archivo', 0], ['Para revisar', 1]]), paga.meses[0].dias[14].eventos);
  assert('calendario: sin ninguna fecha no hay calendario', calendarioDe('acreditaciones_reporte', { listas: [] }) === null);
}

// ── El dibujo ────────────────────────────────────────────────────────────────
{
  const rows = [{ residuo: -50, explicado: 100, cascada: [{ label: 'Licencia <b>', efecto: 300 }, { label: 'Feriado', efecto: -200 }] }];
  const html = escaleraHtml('control_netos', { rows }, { steps: [{}] }, null);
  const izq = [...html.matchAll(/left:([\d.]+)%;width:([\d.]+)%/g)].map(m => [Number(m[1]), Number(m[2])]);
  // Total 50. Los tramos van 0→300, 300→100, 100→50; la escala es 0 a 300.
  assert('cada barra empieza donde terminó la anterior', iguales(izq, [[0, 16.67], [0, 100], [33.33, 66.67], [16.67, 16.66]]), izq);
  assert('los nombres van escapados', html.includes('Licencia &lt;b&gt;'));
}

console.log(`\n${ok} ok, ${fail} fallidos`);
if (fail) process.exit(1);
