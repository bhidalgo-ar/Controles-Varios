// casosDelPaquete.test.js — El Detalle agrupado de los controles del paquete (D-221).
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/casosDelPaquete.test.js
//
// Que cada texto que marca un control tenga su regla lo comprueban los tests de esos controles, a través de
// tests/helpers/legajosAlerta.js. Acá: cómo se juntan, a qué diferencias responde cada fila, y quién elige cómo se ve.
// Datos 100% inventados.

globalThis.document = { addEventListener: () => {} };
const guardado = new Map();
globalThis.localStorage = { getItem: k => guardado.get(k) ?? null, setItem: (k, v) => guardado.set(k, v), removeItem: k => guardado.delete(k) };

const { prepararCasos } = await import('./js/ui/casosDelPaquete.js');
const { enCriollo, motivoDe } = await import('./js/controls/enCriollo.js');
const { casosDeFila } = await import('./js/controls/motivos.js');
const { claveDeCaso, respuestaDeFila, respuestaDeCategoria, conRespuestaDeCategoria, conRespuestaDeFila, conDecision, conLoDeAntes, avance, decidido, filasDeDecisiones, VARIAS } = await import('./js/controls/decisiones.js');
const { formaDeVer, normalizarForma, colorPorCantidad, topeDeAmarillo } = await import('./js/controls/formaDeVer.js');

let ok = 0, fail = 0;
function assert(desc, val, detalle) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc, detalle !== undefined ? `\n    ${JSON.stringify(detalle)}` : ''); fail++; }
}

const COLS = [
  { key: 'legajo', label: 'Legajo', band: 'Legajo', csv: f => f.legajo },
  { key: 'acreditado', label: 'Acreditado', band: 'Paga', csv: f => f.acreditado },
  { key: 'diferencia', label: 'Diferencia', band: 'Paga', csv: f => f.diferencia },
  { key: 'obs', label: 'Observación', band: 'Obs', csv: f => f.obs },
];
const deMenos = (legajo, dif) => ({ legajo, alerta: true, neto: 1000, acreditado: 1000 + dif, diferencia: dif, sugerencia: 'real',
  obs: `Acreditado ${1000 + dif},00 (banco.xlsx, renglón ${legajo}) contra neto 1.000,00: diferencia ${dif},00.` });
const RES = {
  controlId: 'm4p_acreditacion', sistema: 'axton', conteos: { evaluados: 40, alertas: 3 }, nombres: { 1: 'SANGUINETTI JAVIER' },
  filas: [deMenos('1', -10), deMenos('2', -300), { ...deMenos('3', 50) },
    { legajo: '4', alerta: false, aviso: true, obs: 'Un aviso.' }, { legajo: '5', alerta: false, obs: '' }],
};

// ── Los casos iguales, juntos ────────────────────────────────────────────────
{
  const P = prepararCasos(RES, COLS);
  assert('dos legajos con el mismo problema son una categoría; el que es al revés, otra',
    P.categorias.map(c => `${c.nombre}:${c.legajos}`).join('|') === 'Se le acreditó de menos:2|Se le acreditó de más:1|Avisos:1|Sin diferencia:1', P.categorias.map(c => c.nombre));
  assert('lo que no hay que revisar va al final y no se cuenta como diferencia', P.categorias.filter(c => c.marcada).length === 2);
  assert('adentro, la mayor diferencia primero', P.categorias[0].filas.map(x => x.quien).join() === '2,1');
  assert('el nombre va al lado del legajo cuando los archivos lo traen, y si no, no se inventa',
    P.filas.find(x => x.quien === '1').persona === 'SANGUINETTI JAVIER' && P.filas.find(x => x.quien === '2').persona === '');
}
{
  const P = prepararCasos({ ...RES, filas: [{ ...RES.filas[0], alerta: false, aceptado: { at: '' }, obs: 'Entró. Aceptado por el liquidador el 10/12/2026.' }] }, COLS);
  assert('lo aceptado tiene su grupo, no cuenta como diferencia y dice quién y cuándo',
    P.categorias[0].nombre === 'Aceptado por el liquidador' && !P.categorias[0].marcada && P.filas[0].propio[0].includes('10/12/2026'), P.categorias);
}
{
  const nueva = { legajo: '1', alerta: true, obs: 'Un texto que nadie conoce de 10,00 el 2026-11-28.' };
  const otra = { ...nueva, legajo: '2', obs: 'Un texto que nadie conoce de 99,00 el 2026-11-30.' };
  const [a, b] = [nueva, otra].map(f => motivoDe('m4p_acreditacion', f, 'meta4'));
  assert('un texto sin regla no arma una categoría por legajo, y se muestra entero adentro', a.grupo === b.grupo && a.propio[0].includes('10,00') && b.propio[0].includes('99,00'), [a, b]);
}
assert('en una corrida de Axton el texto no nombra a Meta4', !/Meta4/.test(JSON.stringify(
  enCriollo('m4p_ganancias', { obs: 'Ganancias tomó importes acá y los reportes que se subieron no traen sus conceptos.', alerta: true }, 'axton'))));

// ── Responder por categoría o de a uno ───────────────────────────────────────
{
  const claves = new Set(RES.filas.slice(0, 3).flatMap(f => casosDeFila('m4p_acreditacion', f, RES).map(claveDeCaso)));
  const P = prepararCasos(RES, COLS, claves);
  assert('cada fila marcada sabe a qué diferencias del modo revisión responde, sin mezclarse',
    P.filas.filter(x => x.marcada).every(x => x.claves.length === 1) && new Set(P.filas.flatMap(x => x.claves)).size === 3, P.filas.map(x => x.claves));
  const id = 'm4p_acreditacion', [k2, k1] = P.categorias[0].filas.map(x => x.claves);
  let ds = conRespuestaDeFila([], id, k1, 'preguntar');
  ds = conRespuestaDeCategoria(ds, id, [k1, k2], 'bien');
  assert('responder la categoría no pisa lo que ya se respondió de a uno', respuestaDeFila(ds, id, k1) === 'preguntar' && respuestaDeFila(ds, id, k2) === 'bien', ds);
  const item = { id: 'x', controlId: id, control: 'Acreditación', tipo: 'motivo', titulo: 'De menos', unit: 'legajo', claves: [...k1, ...k2], unidades: ['1', '2'],
    casos: RES.filas.slice(0, 2).flatMap(f => casosDeFila(id, f, RES)) };
  assert('un motivo respondido legajo por legajo está decidido en el modo revisión', avance([item], ds).pendientes === 0 && decidido([item], ds).get('x').opcion === VARIAS, avance([item], ds));
  assert('y se exporta un renglón por respuesta', filasDeDecisiones([item], ds).map(f => `${f.unidades} ${f.decision}`).sort().join('|') === '1 Está bien, explicado|1 Preguntar al cliente', filasDeDecisiones([item], ds));
  const pisado = conDecision(ds, item, 'corregir');
  assert('deshacer en el modo revisión devuelve cada respuesta', respuestaDeFila(conLoDeAntes(pisado, item, ds), id, k1) === 'preguntar' && respuestaDeFila(conLoDeAntes(pisado, item, ds), id, k2) === 'bien');
  const r = respuestaDeCategoria(ds, id, [k1, k2]);
  assert('la categoría muestra su respuesta y cuántos tienen la propia', r.opcion === 'bien' && r.propias === 1, r);
  ds = conRespuestaDeCategoria(ds, id, [k1, k2], '');
  assert('sacar la respuesta de la categoría deja la de a uno', respuestaDeFila(ds, id, k1) === 'preguntar' && !respuestaDeFila(ds, id, k2), ds);
  const conNota = conRespuestaDeFila(conDecision([], { controlId: id, claves: k1 }, 'preguntar', 'mandé mail'), id, k1, 'bien');
  assert('cambiar la respuesta no borra la nota', conNota.at(-1).nota === 'mandé mail' && conNota.at(-1).opcion === 'bien', conNota);
}

// ── Quién elige cómo se ve ───────────────────────────────────────────────────
{
  const cliente = { code: 'BANFIELD', name: 'Banfield', vistaResultados: { vista: 'cuadro', respondo: 'legajo', rojoPct: 10 } };
  const f = formaDeVer(cliente);
  assert('sin elegir nada, arranca como dice el cliente', f.actual().vista === 'cuadro' && !f.esPropia());
  let avisos = 0; f.alCambiar(() => { avisos++; });
  f.cambiar({ vista: 'todo', rojoPct: 50 });
  assert('cada analista cambia su vista y la conserva, sin tocar la del cliente', formaDeVer(cliente).actual().vista === 'todo' && avisos === 1 && cliente.vistaResultados.vista === 'cuadro');
  assert('el límite del rojo es siempre el del cliente', formaDeVer(cliente).actual().rojoPct === 10);
  assert('la elección es por cliente', formaDeVer({ code: 'OTRO' }).actual().vista === 'categoria');
  f.volver();
  assert('volver a la del cliente la borra', formaDeVer(cliente).actual().vista === 'cuadro' && !guardado.size);
  assert('lo que falta o no se reconoce vale lo de siempre: por categoría y 5 %',
    [undefined, null, {}, { vista: 'x', rojoPct: 'abc' }, { rojoPct: '' }, { rojoPct: 200 }].every(x => JSON.stringify(normalizarForma(x)) === '{"vista":"categoria","rojoPct":5}'));
  guardado.set('formaDeVer:VIEJO', '{"respondo":"legajo"}');
  const viejo = formaDeVer({ code: 'VIEJO' });
  assert('quien respondía «legajo por legajo» ahora ve los legajos, y puede salir', viejo.actual().vista === 'legajo' && viejo.esPropia() && (viejo.cambiar({ vista: 'categoria' }), viejo.actual().vista === 'categoria'));
  assert('0 % es un límite válido', normalizarForma({ rojoPct: 0 }).rojoPct === 0 && colorPorCantidad(1, 100, 0) === 'error');
}
assert('colores: nadie verde, hasta el 5 % amarillo, más rojo',
  colorPorCantidad(0, 100, 5) === 'ok' && colorPorCantidad(5, 100, 5) === 'warn' && colorPorCantidad(6, 100, 5) === 'error' && topeDeAmarillo(78, 5) === 3);

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail > 0) process.exit(1);
