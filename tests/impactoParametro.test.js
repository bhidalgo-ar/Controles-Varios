// impactoParametro.test.js — «Parámetros con vigencia»: dónde impacta un parámetro, a quién, y qué pasa si nadie lo usó (D-245).
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/impactoParametro.test.js
// Datos 100% inventados.

globalThis.document = { addEventListener: () => {} };
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };

const { impactoDe, nadieLoUso, aQuien, aQuienPorUso } = await import('./js/controls/impactoParametro.js');
const { armarPaquete } = await import('./js/controls/meta4Paquete.js');
const { runM4pParametrosVigencia, summarizeM4pParametrosVigencia } = await import('./js/controls/meta4PaqueteFiscal.js');
const { conDatosDelLegajo } = await import('./js/controls/datosDelLegajo.js');
const { motivosDe } = await import('./js/controls/motivos.js');
const { colaDeRevision } = await import('./js/controls/decisiones.js');
const { filasDelControl } = await import('./js/controls/tablero.js');
const { cuentaHtml } = await import('./js/ui/casosDelPaquete.js');
const { paqueteParametros } = await import('./tests/helpers/paqueteParametros.js');

let ok = 0, fail = 0;
function assert(desc, val, detalle) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc, detalle !== undefined ? `\n    ${JSON.stringify(detalle)}` : ''); fail++; }
}

// ── La fórmula: qué se entiende y qué no ─────────────────────────────────────
const col = (id) => `C${id}`;
const pagas = [{ leg: '1', cols: new Map([['C10', 500], ['C20', 1]]) }, { leg: '2', cols: new Map([['C10', 0], ['C20', 1]]) }];
const de = (codigo, extra = {}) => impactoDe({ idc: '5', formulas: new Map([['20', codigo]]), lectores: ['20'], columnaDe: col, nombreDe: () => 'X', pagas, sumaATotales: false, ...extra });
const quien = (codigo, extra) => { const i = de(codigo, extra); return [i.legajos.join(), i.segura]; };
const es = (desc, codigo, esperado, extra) => assert(desc, JSON.stringify(quien(codigo, extra)) === JSON.stringify(esperado), quien(codigo, extra));

es('un tope sobre un concepto: sólo quien tuvo ese importe', 'acaba(limmax(#10, #5))', ['1', true]);
es('un tope sobre una variable que sale de un concepto', 'x = 0\nx = #10\nacaba(limmax(x,#5))', ['1', true]);
es('una división', 'si #10 > 0 entonces imp = #10/#5', ['1', true]);
es('una multiplicación, de los dos lados', 'a = #5 * #10', ['1', true]);
es('el importe acumula sobre sí mismo', 'x = 0\nx = x + #10\ny = limmax(x,#5)', ['1', true]);
es('ceros adelante del número', 'a = #010 * #005', ['1', true]);
es('una condición con el parámetro no se afirma: los que cobraron el concepto', 'si #10 > #5 entonces acaba(1)', ['1,2', false]);
es('el valor solo tampoco', 'acaba(#5)', ['1,2', false]);
es('si una de las dos veces no se entiende, no se afirma', 'a = #10 * #5\nb = #5 + 1', ['1,2', false]);
es('una variable que sale de una función no se puede seguir', 'x = redondeo(#10)\na = limmax(x,#5)', ['1,2', false]);
es('una variable con un número fijo sumado tampoco: podría no ser cero', 'x = #10 + 100\na = limmax(x,#5)', ['1,2', false]);
es('una variable que nadie asigna tampoco', 'a = limmax(x,#5)', ['1,2', false]);
es('un acumulado de otros meses tampoco', 'x = ##10\na = limmax(x,#5)', ['1,2', false]);
es('una variable que se compara no se asigna', 'x = #10\nsi x = 0 entonces z = 1\na = limmax(x,#5)', ['1', true]);
es('#50 no es el #5', 'a = #10 * #50\nb = #10 / #5', ['1', true]);
es('un importe sin columna en el acumulado no se afirma', 'a = #10 * #5', ['1,2', false], { columnaDe: (id) => (id === '10' ? null : col(id)) });
// Los contraejemplos de la auditoría: con #10 en cero, la cuenta igual cambia o no se puede saber.
const NADA = [{ leg: '1', cols: new Map([['C20', 1]]) }];
for (const [que, codigo] of Object.entries({
  'la variable cambia después de dos puntos': 'x = #10\nsi #3 > 0 entonces b = 2: x = 100\nacaba(limmax(x,#5))',
  'después de «then»': 'x = #10\nsi #3 > 0 then x = 100\nacaba(limmax(x,#5))',
  'después de «else»': 'x = #10\nsi #3 > 0 entonces b=1 else x = 100\nacaba(limmax(x,#5))',
  'la cambia una función': 'x = #10\naux = SQLLeeColumna(sent,1,x)\nacaba(limmax(x,#5))',
  'la fórmula cambia el concepto': '#10 = 100\nacaba(limmax(#10,#5))',
  'lo cambia después': 'x = #10\ny = limmax(x,#5)\n#10 = 0\nacaba(y)',
  'otra lectura en el mismo renglón': 'acaba(#10 * #5 * #30 + #5)',
  'una condición en el mismo renglón': 'si #5 > 100 entonces acaba(#10 * #5 * #30)',
  'lo lee también por número': 'y = limmax(#10,#5)\nz = LeeValConceptoNum(5)\nacaba(y+z)',
  'lo lee con otra función adentro': 'y = limmax(#10,#5)\nz = VAL_SOC.VALOR(Reg(),5,#125)',
  'lee otra columna de la tabla': 'y = limmax(#10,#5)\nz = VAL_SOC.PORCENTAJE(#38,5)',
  'la lectura está partida en dos renglones': 'y = limmax(#10,#5)\nz = VAL_SOC.VALOR(#38,\n5)',
  'la cuenta está partida en dos renglones': 'x = #10 +\n100\nacaba(limmax(x,#5))',
  'una potencia': 'acaba(2 ^ #10 * #5)',
  'el importe divide': 'acaba(100 / #10 * #5)',
})) assert(`no se afirma «nadie lo usó»: ${que}`, !nadieLoUso(de(codigo, { pagas: NADA })), de(codigo, { pagas: NADA }));
assert('si otro concepto lo lee por número, tampoco', !nadieLoUso(de('acaba(#10 * #5)', { pagas: NADA, formulas: new Map([['20', 'acaba(#10 * #5)'], ['30', 'acaba(LeeValConceptoNum(5))']]) })));
assert('con importes ilegibles en el paquete, tampoco', !nadieLoUso(de('acaba(#10 * #5)', { pagas: NADA, incompletas: true })) && nadieLoUso(de('acaba(#10 * #5)', { pagas: NADA })));
assert('si el concepto que lo lee no tiene columna, no se sabe', aQuien(de('acaba(#5)', { columnaDe: () => null })) === 'No se sabe');
assert('un parámetro que además se paga no es seguro aunque nadie tenga el importe', !nadieLoUso(de('a = #10 * #5', { pagas: [pagas[1]], sumaATotales: true })));
assert('nadie lo usó sólo si es seguro', nadieLoUso(de('a = #10 * #5', { pagas: [pagas[1]] })) && !nadieLoUso(de('acaba(#5)', { pagas: [] })) && !nadieLoUso(null));
assert('sin ningún concepto que lo lea no se afirma nada', !nadieLoUso(de('', { lectores: [] })));
assert('un importe en negativo también cuenta', de('a = #10 * #5', { pagas: [{ leg: '3', cols: new Map([['C10', -4]]) }] }).legajos.join() === '3');
assert('en cero para todos y sin entender la fórmula no es «a nadie»', aQuienPorUso({ legajos: [], segura: false }) === 'Dio cero en todos' && aQuienPorUso({ legajos: [], segura: true }) === 'A nadie');

// ── El control entero ────────────────────────────────────────────────────────
const tablas = paqueteParametros(), period = '2026-11', id = 'm4p_parametros_vigencia';
const correr = (t) => { const p = armarPaquete(t); return conDatosDelLegajo(runM4pParametrosVigencia([], [], { paquete: p, period, carga: { tablas: t } }), p, period); };
const r = correr(tablas), fila = (c, x = r) => x.filas.find(f => f.concepto === String(c)), resumen = summarizeM4pParametrosVigencia(r);
assert('corre', !r.error, r.error);
assert('sin valor y nadie tuvo el importe: es un aviso y no cuenta', ['647', '9202'].every(c => fila(c).aviso && !fila(c).alerta && fila(c).caso === 'Nadie lo usó' && aQuien(fila(c).impacto) === 'A nadie'), [fila(647), fila(9202)]);
assert('quien lo usó antes, con valor cargado, no cuenta', fila(9202).impacto.legajos.length === 0 && tablas.acumulado_largo.some(x => x.columna === 'A_DOLAR' && Number(x.valor) > 0));
assert('sin valor y tres legajos con el importe: se marca, y dice quiénes', fila(649).alerta && fila(649).impacto.legajos.join() === '1001,1002,1003' && aQuien(fila(649).impacto) === '3 legajos', fila(649));
assert('con una fórmula que no se puede seguir, son los que podrían estar', fila(6049).alerta && aQuien(fila(6049).impacto) === 'Hasta 12 legajos', fila(6049));
assert('dos valores a la vez se marca igual, con a quién le toca', fila(710).alerta && fila(710).impacto.legajos.join() === '1011,1012', fila(710));
assert('el que está bien no sale', !fila(606));
assert('cuenta: 3 de 6', r.conteos.alertas === 3 && r.conteos.evaluados === 6, r.conteos);
assert('la nota nombra a los que nadie usó', r.notas.some(n => /a nadie le cambió la cuenta/.test(n) && n.includes('647') && n.includes('9202')), r.notas);
const sinFormulas = correr({ ...tablas, formulas_vigentes: undefined });
assert('sin fórmulas en el paquete no se sabe: se marcan como siempre', ['647', '9202', '649'].every(c => fila(c, sinFormulas).alerta && !fila(c, sinFormulas).impacto), sinFormulas.filas);
const nadieRepetido = correr({ ...tablas, val_sociedad: [...tablas.val_sociedad, { ...tablas.val_sociedad[1], VALOR: '7' }] });
assert('dos valores para las mismas fechas se marca aunque nadie lo haya usado', nadieRepetido.filas.some(f => f.concepto === '647' && f.alerta && f.caso === 'Valores distintos'), nadieRepetido.filas);

// Las pagas: ninguna de éstas puede dejar al 649 como «nadie lo usó».
const suena = (desc, t) => { const f = fila(649, correr(t)); assert(desc, f.alerta && f.caso === 'Sin valor', f); };
const sep = (x) => x.columna === 'JUR_SEP' && Number(x.valor) > 0, suyos = ['1001', '1002', '1003'];
suena('quien después pasó a otra sociedad', { ...tablas, acumulado_largo: tablas.acumulado_largo.map(x => (suyos.includes(x.legajo) && x.fec_pago > '2026-11' ? { ...x, sociedad: '02' } : x)) });
suena('un importe ilegible', { ...tablas, acumulado_largo: tablas.acumulado_largo.map(x => (sep(x) ? { ...x, valor: 'S/D' } : x)) });
suena('un importe y su reverso en otro tipo de pago', { ...tablas, acumulado_largo: tablas.acumulado_largo.flatMap(x => (sep(x) ? [x, { ...x, tp_pago: '2', valor: `-${x.valor}` }] : [x])) });

// ── Lo que se responde ───────────────────────────────────────────────────────
const motivos = motivosDe(id, r, resumen);
const cola = colaDeRevision([{ controlId: id, label: 'Parámetros con vigencia', tier: 'warn', summary: resumen, motivos }]);
assert('una respuesta por parámetro marcado', cola.length === 3 && cola.every(i => i.tipo === 'suelto'), cola.map(i => [i.tipo, i.titulo]));
const T = filasDelControl({ controlId: id, label: 'Parámetros con vigencia', results: r, summary: resumen, items: cola });
const casos = T.filas.filter(x => x.grupo === 'caso');
assert('en la lista, tres para resolver, cada uno con su respuesta, y ninguna fila «Todos»', casos.length === 3 && casos.every(x => x.claves.length === 1) && !T.filas.some(x => x.quien === 'Todos'), casos.map(x => [x.quien, x.claves]));
const sepelio = casos.find(x => x.quien.startsWith('649')), dice = (x) => [x.que, x.detalle, x.hacer].join(' | ');
assert('la fila dice en qué fechas y a cuántos', sepelio.detalle === 'Del 01/01/2026 al 30/11/2026' && sepelio.celdas.includes('3 legajos'), [sepelio.detalle, sepelio.celdas]);
const retiro = T.filas.find(x => x.quien.startsWith('647'));
assert('el que nadie usó va en Avisos y dice que no hay nada que corregir', retiro.grupo === 'aviso' && /nadie lo usó/.test(dice(retiro)) && /No hay nada que corregir/.test(dice(retiro)), dice(retiro));
const html = cuentaHtml(T.P, sepelio.fila);
assert('al abrirlo: el concepto, qué hace y los legajos con su nombre', ['5002 Base del impuesto', 'Tope de 4902 Gastos sepelio declarados', '1002', 'ALBELLA GUSTAVO', 'Legajos afectados: 3'].every(t => html.includes(t)), html);
const art = cuentaHtml(T.P, casos.find(x => x.quien.startsWith('6049')).fila);
assert('con más de diez, la lista va plegada y dice que pueden estar', art.includes('<summary>Legajos que pueden estar afectados: 12</summary>'), art);

const dos = correr({ ...tablas, val_sociedad: [...tablas.val_sociedad, ...tablas.val_sociedad.map(v => ({ ...v, ID_SOCIEDAD: '02' }))],
  acumulado_largo: [...tablas.acumulado_largo, ...tablas.acumulado_largo.filter(x => x.legajo === '1001').map(x => ({ ...x, legajo: '2001', sociedad: '02' }))],
  hist_empresas: [...tablas.hist_empresas, { ...tablas.hist_empresas[0], ID_EMPLEADO: '2001', ID_SOCIEDAD: '02' }] });
const s2 = summarizeM4pParametrosVigencia(dos), m2 = motivosDe(id, dos, s2);
assert('con dos sociedades, la cuenta de casos es la del control y cada una tiene sus legajos', m2?.unidades === s2.unitsWithDiff
  && dos.filas.find(f => f.sociedad === '02' && f.concepto === '649').impacto.legajos.join() === '2001', [m2?.unidades, s2.unitsWithDiff]);

console.log(`\n${ok} OK, ${fail} fallas`);
if (fail) process.exit(1);
