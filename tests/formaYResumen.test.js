// formaYResumen.test.js — El mapa de la nómina, la radiografía y el resumen para pegar (D-138).
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/formaYResumen.test.js
// Datos 100% inventados.

globalThis.document = { addEventListener: () => {} };

const { nominaDelControl } = await import('./js/controls/nomina.js');
const { dondeCaen, cortesDelEje, importeCorto, intensidades, textoDeDifs } = await import('./js/ui/formaDeDiferencias.js');
const { textoParaPegar } = await import('./js/ui/resumenParaPegar.js');

let ok = 0, fail = 0;
function assert(desc, val, detalle) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc, detalle !== undefined ? `\n    ${JSON.stringify(detalle)}` : ''); fail++; }
}
const iguales = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const L = { one: 'legajo', many: 'legajos' };

// ── La nómina ────────────────────────────────────────────────────────────────
{
  const s = (n) => ({ unit: 'legajo', unitsTotal: n });
  assert('los legajos van por número, no por letra',
    iguales(nominaDelControl({ rows: [{ legajo: '10' }, { legajo: '9' }, { legajo: '009' }] }, s(2), ['9']), ['9', '10']));
  assert('si el control guardó sólo lo que hay que revisar, no hay mapa',
    nominaDelControl({ filas: [{ legajo: '1' }, { legajo: '2' }] }, s(80), ['1', '2']) === null);
  assert('si uno de los marcados no está en las filas, no hay mapa',
    nominaDelControl({ rows: [{ legajo: '1' }, { legajo: '2' }] }, s(2), ['3']) === null);
  assert('con dos empresas, el mismo número son dos personas',
    iguales(nominaDelControl({ empresas: ['A', 'B'], rows: [{ empresa: 'A', legajo: '1' }, { empresa: 'B', legajo: '1' }] }, s(2), ['A|1']), ['A|1', 'B|1']));
  assert('un control que cuenta centros de costo no tiene mapa',
    nominaDelControl({ rows: [{ legajo: '1' }] }, { unit: 'cc', unitsTotal: 1 }, []) === null);
  assert('un resultado sin filas no rompe', nominaDelControl({}, s(3), []) === null && nominaDelControl(null, null, []) === null);
}

// ── Juntos o repartidos ──────────────────────────────────────────────────────
{
  // Números salteados: del 1100 al 5000 no hay nadie, y aun así son vecinos.
  const nomina = ['1', '2', '1100', '5000', '5001', '6000', '7000', '8000', '9000', '9001'];
  assert('juntos se mide por el lugar en la lista y no por el número', dondeCaen(nomina, ['2', '1100', '5000']).juntos === true);
  const r = dondeCaen(nomina, ['1', '6000', '9001']);
  assert('repartidos dice entre quiénes', r.juntos === false && r.desde === '1' && r.hasta === '9001' && r.n === 3, r);
  assert('un motivo que abarca a casi todos no está "junto"', dondeCaen(nomina, nomina.slice(0, 9)).juntos === false);
  assert('con dos casos no se dice nada', dondeCaen(nomina, ['1', '2', '2']) === null);
}

// ── Chica o grande ───────────────────────────────────────────────────────────
{
  const c = (key, dif, concepto = 'Sueldo') => ({ key, concepto, a: dif, b: 0 });
  const medida = (x) => (x.concepto.endsWith('(cantidad)') ? x.concepto : '');
  const casos = [c('1', 100), c('2', 200), c('3', 300), c('1', 9, 'Horas (cantidad)'), c('4', 1, 'Horas (cantidad)'), c('5', 5, 'Horas (cantidad)')];
  const m = intensidades(casos, medida);
  assert('los días y los pesos no se suman ni se comparan entre sí',
    iguales([...m].map(([k, v]) => [k, v.fuerza]), [['1', 3], ['2', 2], ['3', 3], ['4', 1], ['5', 2]]), [...m]);
  assert('… y el cuadradito dice cada uno por su lado', textoDeDifs(m.get('1').difs) === 'diferencia de 100,00 · Horas (cantidad): 9,00', textoDeDifs(m.get('1').difs));
  assert('todo en pesos: las del mismo legajo se suman', intensidades([c('1', 100), c('1', -50, 'SAC')]).get('1').difs[0][1] === 150);
  assert('sin importes sólo se dice que hay diferencia', textoDeDifs(intensidades([{ key: '1', caso: 'x' }]).get('1').difs) === 'con diferencia');
}

// ── Los ejes ─────────────────────────────────────────────────────────────────
assert('cortes redondos', iguales(cortesDelEje(-130000, 105000), [-100000, 0, 100000]), cortesDelEje(-130000, 105000));
assert('sin recorrido, un solo corte', iguales(cortesDelEje(5, 5), [5]));
assert('importes cortos', iguales([1500000, -250000, 80].map(importeCorto), ['1,5 M', '−250 mil', '80']));

// ── El resumen para pegar ────────────────────────────────────────────────────
{
  const motivos = { motivos: [{}, {}, {}], unidadesSueltas: 2 };
  const base = { cliente: 'Club Atlético Banfield', periodo: 'Noviembre 2026', revisada: false, cambio: null };
  const brutos = { label: 'Brutos', tier: 'error', unidad: L, total: 80, conDif: 18, motivos };
  assert('un control', textoParaPegar({ ...base, controles: [brutos] })
    === 'Club Atlético Banfield, noviembre 2026\nBrutos: 18 de 80 legajos con diferencia, por 3 motivos y 2 casos sueltos.\nEstado: en revisión, todavía no se libera.',
  textoParaPegar({ ...base, controles: [brutos] }));

  const varios = textoParaPegar({ ...base, revisada: true, empresa: 'ACME', unidadCambio: L,
    cambio: { corregidos: ['a', 'b'], salieron: [], siguen: ['c'], nuevos: [], huboCambio: true, sinComparar: [] },
    controles: [brutos, { label: 'NR', tier: 'ok', unidad: L, total: 80, conDif: 0 }, { label: 'Asiento', tier: 'error', unidad: L, total: null, conDif: 0 },
      { label: 'FAL', tier: 'warn', unidad: L, total: 80, conDif: 0 }, { label: 'Neteo', tier: 'unchecked', unidad: L, total: 80, conDif: 80 }, { label: 'COELSA', tier: 'info', unidad: L },
      { label: 'Brutos — Generar Reporte', tier: 'info', unidad: L, sinArchivo: true }] });
  const lineas = varios.split('\n');
  assert('varios controles, cada uno en su grupo', iguales(lineas, [
    'Club Atlético Banfield, noviembre 2026 (empresa ACME)',
    '• Brutos: 18 de 80 legajos con diferencia, por 3 motivos y 2 casos sueltos.',
    '• Asiento: no cierra.',
    '• FAL: quedó algo para revisar.',
    'Sin diferencias: NR.',
    'Sin controlar: Neteo.',
    'Archivos generados: COELSA.',
    'No se pudo generar: Brutos — Generar Reporte.',
    'Contra la corrida anterior (legajos): se corrigieron 2 y sigue 1. Queda 1 para mirar.',
    'Estado: revisada.',
  ]), lineas);
}

console.log(`\n${ok} ok, ${fail} fallidos`);
if (fail) process.exit(1);
