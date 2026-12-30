// cambiosDeFicha.test.js — Quién cambió de puesto, categoría o convenio (D-241): en Dotación se informa, no se marca.
// Lo que pidió el cliente contra lo cargado se prueba en planillaEstandar.test.js.
globalThis.document ??= { addEventListener: () => {} };
globalThis.window ??= { matchMedia: () => ({ matches: false }), addEventListener: () => {} };
const { armarPaquete, runM4pDotacion } = await import('./js/controls/meta4Paquete.js');
const { leerCambio, campoDe, cambiosEntreMeses } = await import('./js/controls/cambiosDeFicha.js');
const { paqueteNetos } = await import('./tests/helpers/paqueteNetos.js');

let ok = 0, fail = 0;
function assert(desc, val, detalle) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc, detalle !== undefined ? `\n    ${JSON.stringify(detalle)}` : ''); fail++; }
}

assert('el detalle de la planilla estándar se parte en el puesto nuevo y el anterior', JSON.stringify(leerCambio('Jefe de planta (antes: Encargado de salón)')) === '{"pedido":"Jefe de planta","antes":"Encargado de salón"}');
assert('un paréntesis que es parte del puesto queda en el puesto', leerCambio('Analista (part time) (antes: Cadete)').pedido === 'Analista (part time)' && leerCambio('Analista (part time)').pedido === 'Analista (part time)' && leerCambio('Analista (part time)').antes === '', leerCambio('Analista (part time) (antes: Cadete)'));
assert('de qué dato habla la novedad', campoDe('Cambio de puesto').k === 'cargo' && campoDe('Nueva categoría').k === 'categoria' && campoDe('Pase de convenio').k === 'convenio' && campoDe('Cambio de área') === null);

const tablas = paqueteNetos({ normales: 2 }), P = '2026-12';
const h = (col, l, id, desde, hasta = '', mas = {}) => ({ ID_EMPLEADO: l, FEC_INICIO: `${desde} 00:00:00`, FEC_FIN: hasta && `${hasta} 00:00:00`, [col]: id, ...mas });
const correr = (cambios = {}) => {
  const t = { ...tablas, ...cambios };
  const r = runM4pDotacion([], [], { paquete: armarPaquete(t, {}), period: P, carga: { tablas: t } });
  return { r, de: (l) => r.filas.filter(f => f.legajo === l && /^Cambió/.test(f.caso)), nota: r.notas.filter(n => /^Cambios de puesto/.test(n)) };
};
const sin = (tabla, l) => tablas[tabla].filter(x => x.ID_EMPLEADO !== l);
const base = correr();
assert('sin cambios no hay filas ni nota, y el primer dato de un ingreso no es un cambio', !base.r.error && base.r.filas.every(f => !/^Cambió/.test(f.caso)) && !base.nota.length, base.r.error || base.r.filas);

{
  const x = correr({ hist_puestos: [...sin('hist_puestos', '1000'), h('ID_PUESTO', '1000', '10', '2020-01-01', '2026-11-30'), h('ID_PUESTO', '1000', '30', '2026-12-01')] });
  assert('un cambio del mes: de qué a qué y desde cuándo, sin alerta', x.de('1000')[0]?.obs === 'De «Analista de cuentas» a «Jefe de planta», desde el 01/12/2026.' && x.de('1000')[0].caso === 'Cambió de puesto' && !x.de('1000')[0].alerta && x.r.conteos.alertas === base.r.conteos.alertas, x.de('1000'));
  const mes = correr({ hist_puestos: [...sin('hist_puestos', '1000'), h('ID_PUESTO', '1000', '30', '2026-11-01')] });
  assert('el paquete no trajo el anterior: dice el de ahora y la nota avisa', mes.de('1000')[0]?.obs === 'Ahora es «Jefe de planta», desde el 01/11/2026.' && /el paquete no lo trae/.test(mes.nota[0]), [mes.de('1000'), mes.nota]);
  const igual = correr({ hist_puestos: [...sin('hist_puestos', '1000'), h('ID_PUESTO', '1000', '10', '2020-01-01', '2026-11-30'), h('ID_PUESTO', '1000', '10', '2026-12-01')] });
  assert('un tramo nuevo con el mismo puesto no es un cambio', !igual.de('1000').length, igual.de('1000'));
}
{
  const cat = (cargado) => correr({ hist_categor: [...sin('hist_categor', '1000'), h('ID_CATEGORIA', '1000', '1', '2020-01-01', '2026-10-31'), h('ID_CATEGORIA', '1000', '2', '2026-11-01', '', { FEC_ULT_ACTUALIZAC: `${cargado} 00:00:00` })] });
  assert('uno del mes anterior, cargado a tiempo, ya salió en ese mes', !cat('2026-11-05').de('1000').length, cat('2026-11-05').de('1000'));
  assert('el mismo cargado después, con fecha para atrás, sale ahora', /De «Administrativo B» a «Vendedor A», desde el 01\/11\/2026/.test(cat('2026-12-10').de('1000')[0]?.obs), cat('2026-12-10').de('1000'));
}
{
  const dos = correr({ hist_puestos: [...sin('hist_puestos', '1000'), h('ID_PUESTO', '1000', '10', '2020-01-01', '2026-11-30'), h('ID_PUESTO', '1000', '30', '2026-12-01')],
    hist_convenios: [...sin('hist_convenios', '1000'), h('ID_CONVENIO', '1000', '1', '2020-01-01', '2026-11-30'), h('ID_CONVENIO', '1000', '99', '2026-12-01')] });
  assert('dos cambios de una persona van en una sola línea', dos.de('1000').length === 1 && dos.de('1000')[0].caso === 'Cambió de convenio y puesto', dos.de('1000'));
  const viejo = correr({ puestos: undefined, hist_puestos: undefined });
  assert('un paquete sin los puestos corre igual', !viejo.r.error && viejo.r.conteos.alertas === base.r.conteos.alertas);
}
{
  const m = (x) => new Map(Object.entries(x)), f = new Map([['2026-11', m({ 1: { cargo: 'CADETE', categoria: 'A' }, 2: { cargo: 'Jefe  de Planta' }, 3: { cargo: 'CADETE' } })], ['2026-12', m({ 1: { cargo: 'ANALISTA', categoria: 'A' }, 2: { cargo: 'JEFE DE PLANTA' }, 3: {}, 4: { cargo: 'CADETE' } })]]);
  const c = cambiosEntreMeses(f, '2026-11', '2026-12');
  assert('Axton: sólo lo que cambió de verdad; ni mayúsculas, ni un ingreso, ni un dato que falta', c.length === 1 && c[0].ID_EMPLEADO === '1' && c[0].antes === 'CADETE' && c[0].ahora === 'ANALISTA', c);
  assert('Axton: sin el Tabulado del mes anterior no hay con qué comparar', cambiosEntreMeses(f, '2026-10', '2026-12') === null);
}

console.log(`\n${ok} ok, ${fail} fallaron`);
if (fail) process.exit(1);
