// fichaDeEntrega.test.js — Lo que se dice de un archivo antes de mandarlo (D-161).
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/fichaDeEntrega.test.js
// Datos 100% inventados.

globalThis.document = { addEventListener: () => {} };

const { fichaDeEntrega, CONTROLES_QUE_ARMAN_ARCHIVO } = await import('./js/controls/fichaDeEntrega.js');
const { CONTROL_REGISTRY } = await import('./js/controls/registry.js');
const { runBrutosReporte, summarizeBrutosReporte } = await import('./js/controls/brutos.js');
const { runNrReporte, summarizeNrReporte } = await import('./js/controls/nr.js');

let ok = 0, fail = 0;
function assert(desc, val, detalle) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc, detalle !== undefined ? `\n    ${JSON.stringify(detalle)}` : ''); fail++; }
}
const tonoDe = (f, que) => f.puntos.find(p => p.que === que)?.tono;
const SIN_AVISOS = { insights: [] };

assert('todos los controles de la ficha existen', CONTROLES_QUE_ARMAN_ARCHIVO.every(id => CONTROL_REGISTRY[id]), CONTROLES_QUE_ARMAN_ARCHIVO.filter(id => !CONTROL_REGISTRY[id]));
const generan = Object.values(CONTROL_REGISTRY).filter(c => c.group?.mode === 'Generar Reporte').map(c => c.id);
assert('todos los que dicen «Generar Reporte» tienen ficha', generan.every(id => CONTROLES_QUE_ARMAN_ARCHIVO.includes(id)), generan.filter(id => !CONTROLES_QUE_ARMAN_ARCHIVO.includes(id)));

{
  const tab = [{ L: '1', N: 'SANGUINETTI JAVIER', A: '01/03/2020', B: 1000 }, { L: '1', N: 'SANGUINETTI JAVIER', A: '01/03/2020', B: 500 }, { L: '2', N: 'ALBELLA GUSTAVO', A: '', B: 2000 }];
  const m = { period: '2026-11', tab: { empleadoColumn: 'L', apellidoNombreColumn: 'N', tabFecAltaColumn: 'A', tabSalBaseColumn: 'B' } };
  const r = runBrutosReporte([], tab, m), f = fichaDeEntrega('brutos_reporte', r, summarizeBrutosReporte(r));
  assert('Brutos: la doble paga es una fila, y el total de control suma las dos', f.puntos.some(p => p.que === 'Una fila por legajo, sin repetidos' && p.valor === '2 filas') && f.puntos.some(p => p.que === 'Total SAL_BASE' && p.valor === '3.500,00'), f.puntos);
  assert('Brutos: avisa los legajos sin fecha de alta', f.puntos[0].tono === 'warn' && f.puntos.find(p => p.que === 'Legajos sin FECHA_ALTA')?.valor === '1', f.puntos);
  assert('Brutos: una columna obligatoria vacía es para mirar; una opcional sin asignar sólo se dice', tonoDe(f, 'La columna A_CTA_FUT_AUMEN sale vacía') === 'warn' && tonoDe(f, 'La columna N_PUESTO sale vacía') === 'info', f.puntos);
  assert('Brutos: la fecha de baja vacía es lo normal y no se nombra', !f.puntos.some(p => /FECHA_BAJA/.test(p.que)));
  const sinSueldo = runBrutosReporte([], [...tab, { L: '3', N: 'ERVITI WALTER', A: '01/03/2020', B: 'a confirmar' }], m);
  assert('Brutos: un legajo sin sueldo básico es para mirar', fichaDeEntrega('brutos_reporte', sinSueldo, SIN_AVISOS).puntos.some(p => p.que === 'Legajos sin SAL_BASE' && p.valor === '1' && p.tono === 'warn'));
  assert('sin filas no hay ficha', fichaDeEntrega('brutos_reporte', { rows: [] }, SIN_AVISOS) === null);
}
{
  const tab = [{ L: '1', N: 'ERVITI WALTER', X: 100 }, { L: '2', N: 'URZI AGUSTIN', X: 0 }];
  const { NR_CONCEPTS } = await import('./js/controls/nr.js');
  const r = runNrReporte([], tab, { period: '2026-11', tab: { empleadoColumn: 'L', tabNombreColumn: 'N', [NR_CONCEPTS[0].tabKey]: 'X' } }), f = fichaDeEntrega('nr_reporte', r, summarizeNrReporte(r));
  assert('NR: cuenta sólo los que van al archivo, y un concepto sin nadie no es un aviso', f.puntos.some(p => p.valor === '1 fila') && f.paraMirar === 0, f.puntos);
}
{
  const aviso = { insights: [{ type: 'warning', label: 'diferencia entre Debe y Haber', value: '10,00' }, { type: 'info', label: 'filas sin cuenta contable', value: 3 }] };
  const no = fichaDeEntrega('finadiet_asiento', { cierra: false, asiento: { totalDebe: 100 } }, aviso);
  assert('un asiento que no cierra: el aviso del control va primero y nadie dice que cierra', no.paraMirar === 1 && no.puntos[0].que === 'Diferencia entre Debe y Haber' && !no.puntos.some(p => p.tono === 'ok'), no.puntos);
  const gtn = fichaDeEntrega('gtn_gsma', { empleados: [{}], avisos: [{}, {}] }, { insights: [{ type: 'warning', label: 'x', value: 1 }] });
  assert('GTN: cuenta los avisos de su lista, que no pasan por el resumen', gtn.paraMirar === 1 && gtn.puntos[0].valor === '2', gtn.puntos);
  assert('Perfumistas y Saldo de vacaciones: los avisos generales no se callan',
    ['planilla_perfumistas', 'saldo_vacaciones'].every(id => fichaDeEntrega(id, { avisos: { generales: ['No cierra contra TOTAL GENERAL'] } }, SIN_AVISOS).paraMirar === 1));
  assert('Importador: si no cuadra contra la planilla, lo dice', fichaDeEntrega('novedades_importador', { summary: { cuadraImporte: false, cuadraCantidad: true } }, SIN_AVISOS).paraMirar === 1);
  assert('una frase partida entre el valor y el rótulo se lee derecha', fichaDeEntrega('neteo_asiento_marval', { diferenciaAntes: 160, lineas: [] },
    { insights: [{ type: 'warning', value: 'Detalle de Meta4 descuadrado', label: 'en 160,00 (Debe mayor)' }] }).puntos[0].que === 'Detalle de Meta4 descuadrado en 160,00 (Debe mayor)');
  assert('un control con error o sin controlar no tiene ficha', fichaDeEntrega('finadiet_asiento', { error: 'x' }, aviso) === null && fichaDeEntrega('novedades_importador', {}, { sinControlar: true, insights: [] }) === null);
  assert('un control que no arma archivos no tiene ficha', fichaDeEntrega('brutos', { rows: [{}] }, SIN_AVISOS) === null);
}

console.log(`\n${ok} ok, ${fail} fallidos`);
if (fail) process.exit(1);
