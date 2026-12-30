// tablero.test.js — La solapa «Controles» (js/controls/tablero.js, D-222): qué fila es para resolver y cuál dio bien, qué
// totales se muestran, cómo se filtra y se ordena, y qué guarda una respuesta dada a varias filas juntas.
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/tablero.test.js
//
// Que el tablero pida responder las mismas diferencias que el modo revisión, en todas las corridas que arman los tests de cada
// control, lo comprueba tests/helpers/motivosCoinciden.js. Datos 100% inventados.

globalThis.document = { addEventListener: () => {} };
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };

const { CONTROL_REGISTRY } = await import('./js/controls/registry.js');
const { VER, columnasDelPaquete, filasDelControl, totalesDelControl, elegirFilas, filasDelLegajo, juntarFilas, respuestasDeFilas, estaResuelta } = await import('./js/controls/tablero.js');
const { colaDeRevision, conRespuestaDeFilas, conRespuestaDeFila, conDecision, conLoDeAntes, avance } = await import('./js/controls/decisiones.js');
const { motivosDe } = await import('./js/controls/motivos.js');

let ok = 0, fail = 0;
function assert(desc, val, detalle) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc, detalle !== undefined ? `\n    ${JSON.stringify(detalle)}` : ''); fail++; }
}

const armar = (controlId, results, summary) => {
  const s = { unit: 'legajo', ...summary };
  const items = colaDeRevision([{ controlId, label: controlId, tier: 'error', summary: s, motivos: motivosDe(controlId, results, s), aparte: results.fueraDeLegajo || [] }]);
  const d = filasDelControl({ controlId, label: controlId, results, summary: s, items });
  return { ...d, items, summary: s, totales: totalesDelControl(controlId, results, s, d.columnas, d.filas) };
};
const deGrupo = (d, g) => d.filas.filter(x => x.grupo === g);

// ── Todos los controles del paquete tienen su fila ───────────────────────────
{
  const delPaquete = Object.keys(CONTROL_REGISTRY).filter(id => CONTROL_REGISTRY[id].paquete);
  assert('todo control del paquete dice qué columnas van en la fila', delPaquete.length > 20 && delPaquete.every(id => VER[id]), delPaquete.filter(id => !VER[id]));
  assert('y ninguno que ya no exista', Object.keys(VER).every(id => delPaquete.includes(id)), Object.keys(VER).filter(id => !delPaquete.includes(id)));
  const sinColumna = delPaquete.flatMap(id => {
    const tiene = new Set(columnasDelPaquete({ controlId: id, period: '2026-12', filas: [], conteos: {} }).map(c => c.key));
    return (VER[id]?.bandas?.flat() || VER[id]?.cols || []).filter(k => typeof k === 'string' && !tiene.has(k)).map(k => `${id}.${k}`);
  });
  assert('las columnas que pide existen en la planilla de cada control', !sinColumna.length, sinColumna);
}

// ── Lo que está mal arriba, lo que dio bien también se ve ────────────────────
const paga = (legajo, neto, acreditado) => ({ legajo, alerta: neto !== acreditado, neto, acreditado, diferencia: acreditado - neto, sugerencia: null,
  obs: neto === acreditado ? '' : `Acreditado ${acreditado},00 (banco.xlsx, renglón ${legajo}) contra neto ${neto},00: diferencia ${acreditado - neto},00.` });
const BANCO = { controlId: 'm4p_acreditacion', sistema: 'axton', period: '2026-12', conteos: { evaluados: 5, alertas: 3 }, nombres: { 1: 'SANGUINETTI JAVIER', 3: 'ERVITI WALTER' },
  filas: [paga('1', 1000, 990), paga('2', 1000, 700), paga('3', 1000, 1000), paga('10', 1000, 1050), paga('200', 1000, 1000)] };
{
  const d = armar('m4p_acreditacion', BANCO, { unitsWithDiff: 3, unitsTotal: 5 });
  assert('los que difieren son para resolver, los demás dieron bien', deGrupo(d, 'caso').length === 3 && deGrupo(d, 'bien').map(x => x.quien).join() === '3,200' && d.faltan === 0, d.filas);
  assert('la fila trae lo que debería, lo que está y la diferencia', d.columnas.map(c => c.label).join() === 'Neto liquidado,Acreditado,Diferencia'
    && d.filas.find(x => x.quien === '2').celdas.join('|') === '1.000,00|700,00|-300,00', d.filas[0]);
  assert('el que dio bien también, con su nombre: para poder comprobarlo', deGrupo(d, 'bien')[0].celdas.join('|') === '1.000,00|1.000,00|0,00' && deGrupo(d, 'bien')[0].persona === 'ERVITI WALTER' && deGrupo(d, 'bien')[0].detalle === 'Sin diferencia', deGrupo(d, 'bien')[0]);
  assert('los dos totales salen de todos los que miró', d.totales.map(t => t.valor).join() === '5000,4740,-260', d.totales);
  assert('si el control no guardó a todos, no hay total: uno de una parte se lee igual que el entero', armar('m4p_acreditacion', BANCO, { unitsWithDiff: 3, unitsTotal: 6 }).totales === null
    && armar('m4p_acreditacion', BANCO, { unitsWithDiff: 3, unitsTotal: 6 }).faltan === 1);
  assert('el total acreditado dice si le falta un archivo del banco', armar('m4p_acreditacion', { ...BANCO, totalSin: 'sin el archivo raro.txt' }, { unitsWithDiff: 3, unitsTotal: 5 }).totales.map(t => t.label).join()
    === 'Neto liquidado, total,Acreditado, total sin el archivo raro.txt,Diferencia' && d.totales[1].label === 'Acreditado, total', d.totales);
  const carga = { legajo: '1', familiares: 1, enMeta4: 1, espC: 100, compC: 100, difC: 0, espH: 0, compH: 0, difH: 0, alerta: false, obs: '' };
  assert('en Cargas de familia lo que queda corto es lo que corresponde, no lo computado', armar('m4p_cargas_familia', { controlId: 'm4p_cargas_familia', period: '2026-11', filas: [carga], notas: [],
    totalSin: 'sin 1 archivo del F.572' }, { unitsWithDiff: 0, unitsTotal: 1 }).totales?.map(t => t.label).join() === 'Corresponde, total sin 1 archivo del F.572,Computada, total,Diferencia');
  const centavos = armar('m4p_acreditacion', { ...BANCO, filas: [...BANCO.filas.slice(0, 4), { ...paga('200', 1000, 1000.4), alerta: false, obs: '' }] }, { unitsWithDiff: 3, unitsTotal: 5 });
  assert('una diferencia que el control deja pasar no dice «Sin diferencia»', deGrupo(centavos, 'bien').find(x => x.quien === '200').detalle === 'Dentro de la tolerancia', deGrupo(centavos, 'bien'));
}
{
  const netos = (extra) => armar('m4p_netos', { controlId: 'm4p_netos', period: '2026-12', conteos: { evaluados: 1, alertas: 0 }, filas: [{ legajo: '1', netoAnt: 1000, netoAct: 1050, varPct: 5, varHabPct: 5, alerta: false, obs: '' }], ...extra },
    { unitsWithDiff: 0, unitsTotal: 1 }).columnas[2].label;
  assert('la variación del neto nombra el mes con que se compara, también en enero', netos({ mesAnterior: '2026-11' }) === 'Variación contra Noviembre 2026' && netos({ mesAnterior: '2025-12' }) === 'Variación contra Diciembre 2025', netos({ mesAnterior: '2026-11' }));
  assert('una corrida que no guardó el mes lo dice sin inventarlo', netos({}) === 'Variación contra el mes anterior', netos({}));
}
{
  const leg = (legajo, haberes, neto) => ({ legajo, haberes, neto, alerta: false, sugerencia: null, obs: '' });
  const r = { controlId: 'm4p_netos_imposibles', period: '2026-12', conteos: { evaluados: 2, alertas: 0 }, filas: [], miradas: [leg('1', 1000, 800), leg('2', 3000, 2500)] };
  const d = armar('m4p_netos_imposibles', r, { unitsWithDiff: 0, unitsTotal: 2 });
  assert('los que el control miró y dieron bien se ven, el mayor primero, y los totales no inventan una diferencia que no mira',
    elegirFilas(deGrupo(d, 'bien')).map(x => x.quien).join() === '2,1' && d.totales.map(t => t.valor).join() === '4000,3300' && deGrupo(d, 'bien')[0].detalle === 'Dio bien', [d.filas, d.totales]);
}
{
  const r = { controlId: 'm4p_contribuciones', period: '2026-12', conteos: { evaluados: 78, alertas: 0 }, fueraDeLegajo: ['ART fijo cambió para todos y lo cargado no lo confirma'],
    filas: [{ legajo: '', quien: 'Todos los legajos · ART fijo', alerta: true, obs: 'ART fijo pasó de 10,00 a 12,00 este mes (78 legajos)', control: 'cambio' }] };
  const d = armar('m4p_contribuciones', r, { unitsWithDiff: 0, unitsTotal: 78 });
  assert('lo que es de todos se responde una sola vez, como caso general', deGrupo(d, 'caso').length === 1 && deGrupo(d, 'caso')[0].quien === 'General' && deGrupo(d, 'caso')[0].claves.length === 1 && deGrupo(d, 'aviso').length === 1, d.filas);
  assert('y dice cuántos dieron bien aunque el control no los haya guardado uno por uno', d.faltan === 78, d.faltan);
}
{
  const r = { controlId: 'm4p_contribuciones', period: '2026-12', conteos: { evaluados: 2, alertas: 0 }, filas: [], nombres: { 1: 'ERVITI WALTER' }, columnasMiradas: ['Concepto', 'Mes anterior', 'Este mes', 'Cargado en Axton'],
    miradas: [{ legajo: '1', dice: 'Entra este mes', cuenta: [['ART fijo', null, 2063, null], ['Seguro de vida', null, '424,62', null]] }, { legajo: '2', dice: 'Igual desde 2026-11-30', cuenta: [] }] };
  const [uno, dos] = elegirFilas(deGrupo(armar('m4p_contribuciones', r, { unitsWithDiff: 0, unitsTotal: 2 }), 'bien'), { orden: 'legajo' });
  assert('el que dio bien dice qué se le miró, y su cuenta se abre sin las columnas que no traen nada', uno.detalle === 'Entra este mes' && uno.persona === 'ERVITI WALTER'
    && JSON.stringify(uno.cuenta) === JSON.stringify({ columnas: ['Concepto', 'Este mes'], filas: [['ART fijo', '2.063,00'], ['Seguro de vida', '424,62']] }), uno);
  assert('sin nada para abrir no hay cuenta, y las fechas van como se escriben', !dos.cuenta && dos.detalle === 'Igual desde 30/11/2026', dos);
}
{
  const r = { controlId: 'm4p_ganancias_impuesto', period: '2026-12', conteos: { evaluados: 3, alertas: 1 }, columnasMiradas: ['Paso', 'Corresponde', 'Sistema'], miradas: [{ legajo: '3', corresponde: 0, sistema: 0, dif: 0, dice: 'La retención da igual' }],
    filas: [{ legajo: '1', paso: 'Retención del mes', corresponde: 10, sistema: 30, dif: 20, efecto: 20, caso: 'la retención no sale de la cuenta', obs: '', alerta: true },
      { legajo: '2', paso: 'Sin comparar', corresponde: null, sistema: null, dif: null, efecto: null, caso: 'falta un dato', sinComparar: true, obs: 'Sin comparar: faltan los aportes del mes.', alerta: true }] };
  const d = armar('m4p_ganancias_impuesto', r, { unitsWithDiff: 1, unitsTotal: 3 });
  assert('el que no se pudo comparar no se cuenta como que dio bien', d.faltan === 0 && d.dudosos === 1 && deGrupo(d, 'bien').map(x => x.quien).join() === '3' && deGrupo(d, 'aviso').map(x => x.quien).join() === '2', d.filas);
}
{
  const r = { controlId: 'm4p_acreditacion', conteos: { evaluados: 1, alertas: 1 }, filas: [700, 400].map(v => ({ legajo: '1', alerta: true, neto: null, acreditado: v, diferencia: null, sugerencia: 'real',
    archivo: `${v}.txt`, obs: 'Acreditación (renglón 4) sin una paga del legajo con ese neto, ni en el mes ni en los otros meses del paquete.' })) };
  const d = armar('m4p_acreditacion', r, { unitsWithDiff: 1, unitsTotal: 1 });
  assert('dos acreditaciones de distinto importe en el mismo renglón de dos archivos se responden por separado', deGrupo(d, 'caso').length === 2 && d.filas[0].claves[0] !== d.filas[1].claves[0], d.filas.map(x => x.claves));
}
{
  const r = { rows: [{ legajo: '1' }, { legajo: '2' }], resumen: {} };
  const s = { unitsWithDiff: 1, unitsTotal: 2, resumen: { unitKeys: [{ key: '1' }] } };
  const d = armar('un_control_viejo', r, s);
  assert('un control que no es del paquete también entra: el legajo que marcó, para responder', deGrupo(d, 'caso').map(x => x.quien).join() === '1' && deGrupo(d, 'caso')[0].claves.length === 1, d.filas);
}

// ── Elegir: por legajo, del … al …, por concepto ─────────────────────────────
{
  const f = (n, quien, peso, conceptos = [], tipo = 'x', persona = '') => ({ n, quien, persona, peso, conceptos, tipo });
  const xs = [f(0, '100', 5, ['Horas extras']), f(1, '9', 50, ['Bono'], 'y'), f(2, '10', 20, ['Horas extras', 'Bono']), f(3, 'General', 0), f(4, '101', 1, [], 'x', 'FALCIONI JULIO CESAR')];
  const q = (o) => elegirFilas(xs, o).map(x => x.quien).join();
  assert('de entrada, la mayor diferencia primero', q() === '9,10,100,101,General', q());
  assert('por legajo ordena como número, y al revés también', q({ orden: 'legajo' }) === '9,10,100,101,General' && q({ orden: 'legajo', alReves: true }) === 'General,101,100,10,9', q({ orden: 'legajo' }));
  assert('del legajo 1 al 100 incluye al 100 y deja afuera lo que no es de un legajo', q({ desde: '1', hasta: '100', orden: 'legajo' }) === '9,10,100');
  assert('sirve con un solo extremo', q({ desde: '100', orden: 'legajo' }) === '100,101');
  assert('por concepto: todas las horas extras', q({ concepto: 'Horas extras', orden: 'legajo' }) === '10,100');
  assert('un legajo exacto trae ése y no los que lo contienen; un pedazo, todos', q({ busca: '10' }) === '10' && q({ busca: '1', orden: 'legajo' }) === '10,100,101');
  assert('por nombre, sin importar el orden ni las mayúsculas', q({ busca: 'julio falcioni' }) === '101');
  assert('los filtros se suman', q({ concepto: 'Bono', tipo: 'y' }) === '9');
}

// ── El mismo legajo en otro control ──────────────────────────────────────────
{
  const f = (quien, sociedad) => ({ quien, fila: { f: { sociedad } } }), clave = (s) => String(s).replace(/^0+/, '');
  const xs = [f('7'), f('0007 · EMPRESA B'), f('17'), f('7', 'A'), { quien: '7', aviso: { titulo: 'x' } }];
  const cuales = (x) => filasDelLegajo(xs, x, clave).map(y => xs.indexOf(y)).join();
  assert('se encuentra con la clave del cliente, sin traer el 17 ni los avisos generales', cuales({ quien: '007' }) === '0,1,3', cuales({ quien: '007' }));
  assert('con empresa en los dos lados tiene que ser la misma', cuales({ quien: '7 · EMPRESA A' }) === '0,3' && cuales({ quien: '7', sociedad: 'B' }) === '0,1', cuales({ quien: '7', sociedad: 'B' }));
}

// ── Responder varias de una vez ──────────────────────────────────────────────
{
  const id = 'm4p_acreditacion', d = armar(id, BANCO, { unitsWithDiff: 3, unitsTotal: 5 }), casos = deGrupo(d, 'caso');
  const antes = conDecision(conRespuestaDeFila([], id, casos[0].claves, 'preguntar'), { controlId: id, claves: casos[1].claves }, 'despues', 'espero el listado');
  const ds = conRespuestaDeFilas(antes, id, casos.slice(0, 2).map(x => x.claves), 'bien', 'T');
  const r = respuestasDeFilas(ds, id, d.filas);
  assert('las elegidas quedan con la respuesta nueva y la otra sigue sin responder', r.get(casos[0].n) === 'bien' && r.get(casos[1].n) === 'bien' && r.get(casos[2].n) === '', [...r]);
  assert('una decisión por fila, sin perder la nota que tenía', ds.length === 2 && ds[1].nota === 'espero el listado' && ds.every(x => x.fila), ds);
  assert('el modo revisión cuenta lo mismo', avance(d.items, ds).pendientes === d.items.filter(i => i.claves.includes(casos[2].claves[0])).length, avance(d.items, ds));
  assert('dejar sin resolver las saca', conRespuestaDeFilas(ds, id, casos.map(x => x.claves), '').length === 0);
  const vuelta = respuestasDeFilas(conLoDeAntes(ds, { controlId: id, claves: casos.flatMap(x => x.claves) }, antes), id, d.filas);
  assert('deshacer devuelve a cada una lo que tenía', vuelta.get(casos[0].n) === 'preguntar' && vuelta.get(casos[1].n) === 'despues' && vuelta.get(casos[2].n) === '', [...vuelta]);
  assert('«para después» sigue faltando; el resto de las respuestas, no', !estaResuelta('despues') && !estaResuelta('') && ['bien', 'corregir', 'preguntar', 'varias'].every(estaResuelta));
  assert('no toca lo respondido en otro control', conRespuestaDeFilas([{ controlId: 'otro', claves: casos[0].claves, opcion: 'bien', nota: '' }], id, [casos[0].claves], 'corregir').find(x => x.controlId === 'otro').opcion === 'bien');
  const repetida = conRespuestaDeFilas([], id, [casos[0].claves, casos[0].claves], 'bien');
  assert('dos renglones iguales son una sola decisión', repetida.length === 1, repetida);
}

{ // Ganancias contra los meses anteriores: un legajo es una fila, con todos sus renglones adentro (D-238 y D-244)
  const id = 'm4p_ganancias_variaciones', porque = (t) => `Subió. Puede ser porque ${t}. Confirmalo en el recibo.`, dos = 'este mes suma 2 liquidaciones y 10/2026 suma 1';
  const de = (legajo, renglon, anterior, actual, obs = porque(dos)) => ({ legajo, renglon, anterior, promedio: anterior, actual, dif: actual - anterior, variacion: (actual - anterior) / anterior, alerta: true, caso: renglon, obs });
  const deGan = (filas, extra = {}) => {
    const results = { controlId: id, period: '2026-11', filas, legajosAlerta: [...new Set(filas.map(f => f.legajo))], notas: [], conteos: { evaluados: 5 }, ...extra }, summary = { unit: 'legajo', unitsTotal: 5, unitsWithDiff: results.legajosAlerta.length };
    const items = colaDeRevision([{ controlId: id, label: 'Ganancias', tier: 'warn', summary, motivos: motivosDe(id, results, summary) }]);
    return filasDelControl({ controlId: id, label: 'Ganancias', results, summary, items });
  };
  const d = deGan([de('1', 'Bruto gravado', 100, 150, porque(`${dos}; o porque cambió el concepto 3120 Bono (+50,00)`)), de('1', 'Impuesto retenido', 10, 30, porque(`${dos}; o porque el bruto cambió +50 %`)),
    de('2', 'Jubilación', 11, 16.5, porque('cambió el concepto 6005 Jubilación (+5,50); o porque el bruto cambió +50 %')), de('2', 'Cargas de familia', 5, 1, 'Bajó. No se encontró una causa en estos datos.')],
    { columnasMiradas: ['Renglón', 'Último mes con dato', 'Promedio del año', 'Este mes', 'Variación'], miradas: [{ legajo: '3', dice: 'Ninguno cambió', cuenta: [['Impuesto retenido', 7, 7, 8, '+14 %']] }] });
  const [uno, otro] = ['1', '2'].map(q => d.filas.find(x => x.quien === q));
  assert('una fila por legajo, que responde por todos sus renglones', d.filas.length === 3 && uno.partes.length === 2 && uno.claves.length === 2, d.filas.map(x => x.quien));
  assert('en la fila va lo retenido en los dos meses, y del que dio bien también', uno.celdas.join('|') === '10,00|30,00|+20,00' && d.filas.find(x => x.quien === '3').celdas.join('|') === '7,00|8,00|+1,00', d.filas.map(x => x.celdas));
  assert('sin el renglón del impuesto no se inventa un cero', otro.celdas.join('') === '', otro.celdas);
  assert('manda la causa concreta, no la cantidad de liquidaciones', uno.detalle === 'Causa posible: cambió el concepto 3120 Bono (+50,00)' && uno.tipo === 'Cambió un concepto', uno);
  assert('un renglón sin causa no queda tapado por la de otro', otro.tipo === 'Sin causa a la vista' && /1 renglón sin causa/.test(otro.detalle) && otro.causas.at(-1) === 'Sin causa a la vista: Cargas de familia', otro);
  assert('el concepto de un aporte no es la causa', otro.detalle.startsWith('Causa posible: el bruto cambió'), otro.detalle);
  const detalle = { mesRef: '2026-10', renglones: [de('1', 'Bruto gravado', 100, 150), de('1', 'Obra social', 3, 3), de('1', 'Cuota sindical', 0, 0)].map(x => ({ ...x, mesRef: '2026-10' })) };
  const j = juntarFilas(id, d, uno.partes, { causas: uno.causas, detalle, period: '2026-11' });
  assert('adentro, un renglón por concepto, los marcados primero, y el mes en el título', j.filas.map(f => f.celdas[0]).join() === 'Bruto gravado,Impuesto retenido,Obra social' && j.columnas[1].label === 'Octubre 2026' && j.columnas[2].label === 'Noviembre 2026', j);
  assert('las causas van arriba y no una por renglón', j.comun.length === 3 && !j.columnas.some(c => c.label === 'Qué pasó'), j);
}

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail > 0) process.exit(1);
