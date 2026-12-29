// datosDelLegajo.test.js — Quién es cada legajo (D-230): lo que valía en el mes controlado, y nada si no vino.
globalThis.document ??= { addEventListener: () => {} };
globalThis.window ??= { matchMedia: () => ({ matches: false }), addEventListener: () => {} };
const { armarPaquete, runM4pNetos } = await import('./js/controls/meta4Paquete.js');
const { datosDeLegajos, conDatosDelLegajo, textoDeLegajo } = await import('./js/controls/datosDelLegajo.js');
const { resultadoEnAxton } = await import('./js/controls/axtonPaquete.js');
const { paqueteNetos } = await import('./tests/helpers/paqueteNetos.js');

let ok = 0, fail = 0;
function assert(desc, val, detalle) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc, detalle !== undefined ? `\n    ${JSON.stringify(detalle)}` : ''); fail++; }
}
const tablas = paqueteNetos({ normales: 2 }), armar = (t) => armarPaquete({ ...tablas, ...t });
const de = (t, l = '1000') => { const d = datosDeLegajos(armar(t), [l], '2026-12-31'); return textoDeLegajo(d.datosLegajo[l], '2026-12'); };

{
  const d = datosDeLegajos(armar(), ['1000', '1003'], '2026-12-31');
  assert('el nombre, con el apellido adelante', d.nombres['1000'] === 'SANGUINETTI JAVIER' && !d.nombres['1001'], d.nombres);
  assert('convenio, categoría, cargo y antigüedad, en ese orden', textoDeLegajo(d.datosLegajo['1000'], '2026-12') === 'Comercio · Administrativo B · Analista de cuentas · 6 años de antigüedad', d.datosLegajo);
  assert('el que entró este mes, y sin categoría', textoDeLegajo(d.datosLegajo['1003'], '2026-12') === 'Fuera de convenio · Jefe de planta · menos de un mes de antigüedad', d.datosLegajo['1003']);
}
{
  const h = (id, desde, hasta) => ({ ID_EMPLEADO: '1000', FEC_INICIO: `${desde} 00:00:00`, FEC_FIN: hasta && `${hasta} 00:00:00`, ID_CATEGORIA: id });
  assert('de la historia, lo que valía en el mes y no lo que empieza después', /Administrativo B/.test(de({ hist_categor: [h('2', '2020-01-01', '2026-06-30'), h('1', '2026-07-01', '2026-12-31'), h('2', '2027-01-01', '')] })));
  assert('el que se fue muestra lo último que tuvo', /Vendedor A/.test(de({ hist_categor: [h('1', '2020-01-01', '2024-12-31'), h('2', '2025-01-01', '2026-12-10')] })));
  assert('un código sin nombre no se muestra', !/·  ·|\b77\b/.test(de({ hist_categor: [h('77', '2020-01-01', '')] })) && /^Comercio · Analista/.test(de({ hist_categor: [h('77', '2020-01-01', '')] })), de({ hist_categor: [h('77', '2020-01-01', '')] }));
}
{
  const viejo = { empleados: tablas.empleados.map(({ ID_EMPLEADO, CUIL }) => ({ ID_EMPLEADO, CUIL })), convenios: undefined, categorias: undefined, puestos: undefined, hist_puestos: undefined };
  const d = datosDeLegajos(armar(viejo), ['1000'], '2026-12-31');
  assert('un paquete bajado antes no trae el nombre: queda sin él, sin inventarlo, y con la antigüedad', Object.keys(d.nombres).length === 0 && textoDeLegajo(d.datosLegajo['1000'], '2026-12') === '6 años de antigüedad', d);
}
assert('la antigüedad cumplida, sin redondear para arriba', textoDeLegajo({ desde: '2025-12-31' }, '2026-12') === '1 año de antigüedad' && textoDeLegajo({ desde: '2026-01-31' }, '2026-02') === 'menos de un mes de antigüedad'
  && textoDeLegajo({ desde: '2026-07-01' }, '2026-12') === '5 meses de antigüedad' && textoDeLegajo({ desde: '2027-01-01' }, '2026-12') === '' && textoDeLegajo(undefined, '2026-12') === '');
{
  const p = armar(), r = runM4pNetos([], [], { paquete: p, period: '2026-12', carga: { tablas } }), con = conDatosDelLegajo(r, p, '2026-12');
  assert('sólo suma quién es: no toca ninguna fila', JSON.stringify(con.filas) === JSON.stringify(r.filas) && !r.nombres && con.nombres['1007'] === 'ERVITI WALTER');
  const falla = { error: 'No corrió', filas: [] };
  assert('un control que no corrió queda igual', conDatosDelLegajo(falla, p, '2026-12') === falla);
  const ax = resultadoEnAxton('m4p_netos', con, { nombresDe: (ls) => Object.fromEntries(ls.map(l => [l, 'URZI AGUSTIN'])), fichasDe: () => ({ 1000: { cargo: 'Utilero' } }), avisos: [], meses: [] }, '2026-12');
  assert('en Axton, el nombre y la ficha salen del Tabulado y la antigüedad queda', ax.nombres['1000'] === 'URZI AGUSTIN' && ax.datosLegajo['1000'].cargo === 'Utilero' && ax.datosLegajo['1000'].desde === '2020-01-01', ax.datosLegajo['1000']);
}

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail) process.exit(1);
