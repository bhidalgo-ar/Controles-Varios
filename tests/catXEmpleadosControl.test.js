// catXEmpleadosControl.test.js — Test del control "EE x CATEG"
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/catXEmpleadosControl.test.js
//
// Cubre summary.tabTotal/summary.diff: el Tabulado trae una fila por
// liquidación, no por empleado — un legajo con doble liquidación en el mes
// contaba dos veces (tabRows.length) en vez de una (tabByEmp.size), dando un
// "−1" permanente aunque el control diga que todo coincide.
//
// Datos 100% inventados (legajos '1'/'2', apellidos Sanguinetti/Falcioni).

globalThis.document = { addEventListener: () => {} };

// En hora argentina, que es la de las computadoras del equipo: en UTC la fecha corrida un día no se ve.
process.env.TZ = 'America/Argentina/Buenos_Aires';

const { runCatXEmpleados, summarizeCatXEmpleados, buildFichasCatXEmpleados } = await import('./js/controls/catXEmpleados.js');
const { semaforoTierOf } = await import('./js/controls/semaforo.js');

const { motivosNoCoinciden } = await import('./tests/helpers/motivosCoinciden.js');
let ok = 0, fail = 0;
function assert(desc, val, detalle) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc, detalle ? `\n    ${detalle}` : ''); fail++; }
}

const mapping = {
  cat: { idEmpColumn: 'Legajo', apellidoColumn: 'Apellido', nombreColumn: 'Nombre', fBajaColumn: 'F_BAJA' },
  tab: { empleadoColumn: 'Legajo', apellidoNombreColumn: 'Apellido y Nombre' },
};

// ── Caso base: 1 fila del Tabulado por empleado, todo coincide ──────────────

const catBase = [
  { Legajo: '1', Apellido: 'Sanguinetti', Nombre: 'Javier' },
  { Legajo: '2', Apellido: 'Falcioni', Nombre: 'Julio' },
];
const tabBase = [
  { Legajo: '1', 'Apellido y Nombre': 'Sanguinetti Javier' },
  { Legajo: '2', 'Apellido y Nombre': 'Falcioni Julio' },
];
const rBase = runCatXEmpleados(catBase, tabBase, mapping);
assert('caso base: tabTotal cuenta 2 empleados', rBase.summary.tabTotal === 2);
assert('caso base: diff es 0 (coinciden)', rBase.summary.diff === 0);
assert('caso base: summarize da status success', summarizeCatXEmpleados(rBase).status === 'success');

// ── El bug real: un legajo con DOS liquidaciones en el Tabulado ─────────────
//
// 2 empleados en Rep. Categ., 2 empleados reales en el Tabulado — pero el
// legajo 1 tiene dos filas (dos liquidaciones el mismo mes). Antes del fix,
// tabTotal contaba 3 (filas crudas) y diff salía en −1 aunque los dos
// archivos coincidan en cantidad de EMPLEADOS.

const tabDoble = [
  { Legajo: '1', 'Apellido y Nombre': 'Sanguinetti Javier' },
  { Legajo: '1', 'Apellido y Nombre': 'Sanguinetti Javier' },   // segunda liquidación del mismo legajo
  { Legajo: '2', 'Apellido y Nombre': 'Falcioni Julio' },
];
const rDoble = runCatXEmpleados(catBase, tabDoble, mapping);
assert('con doble liquidación del mismo legajo, tabTotal sigue contando 2 empleados (no 3 filas)',
  rDoble.summary.tabTotal === 2);
assert('con doble liquidación, diff es 0 — no "−1" con todo coincidiendo',
  rDoble.summary.diff === 0);
assert('summarize() da success, no un headline con diferencia neta falsa',
  summarizeCatXEmpleados(rDoble).status === 'success');

// ── Diferencia real: falta un empleado de verdad en el Tabulado ─────────────

const tabFaltante = [
  { Legajo: '1', 'Apellido y Nombre': 'Sanguinetti Javier' },
];
const rFaltante = runCatXEmpleados(catBase, tabFaltante, mapping);
assert('diferencia real (falta legajo 2 en el Tabulado): diff es +1',
  rFaltante.summary.diff === 1);
assert('el legajo faltante se lista en missingInTab',
  rFaltante.missingInTab.some(m => m.id === '2'));

// ══════════════════════════════════════════════════════════════════════
// La ficha por legajo y la matriz campo × legajo
// ══════════════════════════════════════════════════════════════════════
//
// Lo que fija: que un legajo con varios campos mal salga UNA vez y no una por
// campo, que "sin comparar" no se lea nunca como cero, y que la matriz sepa
// distinguir un campo que falla en toda la nómina de uno que falla en dos
// legajos — que es la pregunta que la solapa "Por campo" viene a contestar.
//
// Datos inventados: legajos '1' a '6' y jugadores de Banfield.

const mappingCampos = {
  cat: {
    idEmpColumn: 'Legajo', apellidoColumn: 'Apellido', nombreColumn: 'Nombre',
    puestoColumn: 'Puesto', centroCostoColumn: 'CC', departamentoColumn: 'Depto',
    fBajaColumn: 'F_BAJA',
  },
  tab: {
    empleadoColumn: 'Legajo', apellidoNombreColumn: 'Apellido y Nombre',
    puestoColumn: 'Puesto', ccColumn: 'CC', deptoColumn: 'Depto',
  },
};

const PLANTEL = [
  ['1', 'Sanguinetti', 'Javier'],
  ['2', 'Albella',     'Gustavo'],
  ['3', 'Falcioni',    'Julio Cesar'],
  ['4', 'Silva',       'Santiago'],
  ['5', 'Lucchetti',   'Cristian'],
  ['6', 'Erviti',      'Walter'],
];

// El centro de costo se renombró en el sistema y NO en el Tabulado: no coincide
// en 5 de 6 legajos — eso es una carga masiva. El puesto, en cambio, falla en
// dos, y uno de esos dos es el único campo que ese legajo tiene mal: ahí sí hay
// que ir a mirar al empleado.
const catCampos = PLANTEL.map(([id, ap, no], i) => ({
  Legajo: id, Apellido: ap, Nombre: no,
  Puesto: (i === 0 || i === 3) ? 'SUPERVISOR' : 'ANALISTA',
  CC: i === 0 ? 'ADMINISTRACION' : 'ADMINISTRACION CENTRAL',
  Depto: 'SOPORTE',
  F_BAJA: '',
}));
const tabCampos = PLANTEL.map(([id, ap, no]) => ({
  Legajo: id, 'Apellido y Nombre': `${ap} ${no}`,
  Puesto: 'ANALISTA', CC: 'ADMINISTRACION', Depto: 'SOPORTE',
}));

const rCampos = runCatXEmpleados(catCampos, tabCampos, mappingCampos);

assert('un legajo con dos campos distintos aparece UNA vez, con sus dos diffs',
  rCampos.fieldDiscrepancies.filter(e => e.id === '4').length === 1
  && rCampos.fieldDiscrepancies.find(e => e.id === '4').diffs.length === 2);

assert('la ficha guarda TODOS los campos, no sólo los que difieren',
  rCampos.fieldDiscrepancies.find(e => e.id === '4').campos.length === 3);

assert('y cada campo dice si coincide o difiere',
  rCampos.fieldDiscrepancies.find(e => e.id === '4').campos
    .filter(c => c.estado === 'coincide').length === 1);

const porCampo = new Map(rCampos.byField.map(f => [f.key, f]));

assert('la matriz cuenta, por campo, en cuántos legajos no coincide',
  porCampo.get('CENTRO_COSTO').difieren === 5
  && porCampo.get('PUESTO').difieren === 2
  && porCampo.get('DEPTO').difieren === 0);

assert('…y en cuántos sí, sobre los legajos que están en los dos archivos',
  porCampo.get('CENTRO_COSTO').comparados === 6
  && porCampo.get('CENTRO_COSTO').coinciden === 1);

assert('el campo que falla en casi toda la nómina se marca como carga masiva',
  porCampo.get('CENTRO_COSTO').masivo === true);

assert('…y el que falla en dos, no: un cliente chico no convierte dos casos en una carga masiva',
  porCampo.get('PUESTO').masivo === false);

assert('la matriz sale ordenada de peor a mejor',
  rCampos.byField.map(f => f.key).join(',') === 'CENTRO_COSTO,PUESTO,DEPTO',
  rCampos.byField.map(f => `${f.key}:${f.difieren}`).join(' '));

// ── Un campo que no se puede comparar no se completa con "coincide" ─────────

const sinDepto = {
  cat: { ...mappingCampos.cat, departamentoColumn: null },
  tab: mappingCampos.tab,
};
const rSinDepto = runCatXEmpleados(catCampos, tabCampos, sinDepto);
const deptoSin = rSinDepto.byField.find(f => f.key === 'DEPTO');

assert('un campo sin columna de un lado sale como no comparable, no como coincidente',
  deptoSin.comparable === false && deptoSin.comparados === 0 && deptoSin.coinciden === 0);

assert('…y sus legajos quedan todos en "sin comparar"',
  deptoSin.sinComparar === rSinDepto.universo);

// ── Las fichas ─────────────────────────────────────────────────────────────

const fichas = buildFichasCatXEmpleados(rCampos);

assert('hay una ficha por legajo con algo para revisar, no una por campo',
  fichas.length === rCampos.fieldDiscrepancies.length
    + rCampos.missingInTab.length + rCampos.missingInCat.length);

const f4 = fichas.find(f => f.id === '4');
assert('la ficha cerrada dice el legajo, el nombre y cuántos campos no coinciden',
  f4.id === '4' && f4.name === 'Silva Santiago' && f4.amount === '2'
  && f4.badge.text === '2 campos no coinciden', JSON.stringify({ id: f4.id, name: f4.name, amount: f4.amount }));

assert('la tira de conciliación es el conteo de campos, y cierra: 3 − 0 − 1 = 2',
  f4.body.strip.map(p => p.value).join(',') === '3,0,3,1,2',
  f4.body.strip.map(p => `${p.label}=${p.value}`).join(' · '));

assert('la última pastilla antes del residuo va invertida y el residuo es lo que no coincide',
  f4.body.strip[3].invert === true && f4.body.strip[4].residuo === true);

assert('abierta trae un renglón por campo con el valor de cada lado',
  f4.body.detail.rows.length === 3
  && f4.body.detail.rows.some(r => r.campo === 'Puesto' && r.cat === 'SUPERVISOR' && r.tab === 'ANALISTA'));

assert('y el renglón que difiere queda marcado, el que coincide no',
  f4.body.detail.rows.find(r => r.campo === 'Departamento').tone === 'pos'
  && f4.body.detail.rows.find(r => r.campo === 'Puesto').tone === 'neg');

assert('la conclusión distingue el campo de toda la nómina del de este empleado',
  /toda la nómina y uno de este empleado/.test(f4.body.conclusion.title),
  f4.body.conclusion.title);

// El legajo 1 tiene mal SÓLO el puesto, que falla en dos legajos de seis.
const f1 = fichas.find(f => f.id === '1');
assert('el legajo cuyo único campo distinto casi no falla en el resto dice que es de ese empleado',
  /^Es de este empleado/.test(f1.body.conclusion.title), f1.body.conclusion.title);

// El legajo 2 tiene mal SÓLO el centro de costo, que falla en cinco de seis.
const f2 = fichas.find(f => f.id === '2');
assert('…y el que sólo tiene mal el campo que falla en toda la nómina dice que NO es de ese empleado',
  /^No parece de este empleado/.test(f2.body.conclusion.title), f2.body.conclusion.title);

assert('ese legajo lleva la marca de carga masiva, que es el segundo eje del filtro',
  f2.masivo === true && f2.marks.some(m => /carga masiva/.test(m.text)));

assert('y el que es puntual no la lleva',
  f1.masivo === false && f1.marks.length === 0);

// ── El legajo que está en un solo archivo ──────────────────────────────────

const rAusente = runCatXEmpleados(catCampos, tabCampos.slice(0, 5), mappingCampos);
const fAusente = buildFichasCatXEmpleados(rAusente).find(f => f.id === '6');

assert('el legajo que está en un archivo y no en el otro tiene su ficha',
  Boolean(fAusente) && fAusente.estado === 'sinComparar');

assert('y su "no coinciden" es "—", nunca 0: no se pudo saber, no se lee como aprobado',
  fAusente.amount === null && fAusente.difieren === null
  && fAusente.body.strip[4].value === '—', JSON.stringify(fAusente.body.strip));

assert('sus tres campos quedan sin comparar, con el valor del lado que sí lo tiene',
  fAusente.body.detail.rows.every(r => r.estado === 'Sin comparar')
  && fAusente.body.detail.rows.find(r => r.campo === 'Puesto').tab === '—');

// ── Una corrida vieja, guardada en la base antes de esta versión ───────────
//
// Las corridas se guardan y se vuelven a dibujar tal cual. Una guardada antes
// sólo tiene los campos que NO coincidían: con eso no se puede armar la ficha
// sin inventar los que sí coincidían, así que no se arma ninguna (y la pantalla
// no ofrece esas dos solapas).

const corridaVieja = {
  summary: { catActivos: 2, tabTotal: 2, missingInTabCount: 0, missingInCatCount: 0, fieldDiscrepancyCount: 1 },
  missingInTab: [], missingInCat: [],
  fieldDiscrepancies: [{ id: '1', apellido: 'Sanguinetti', nombre: 'Javier',
    diffs: [{ field: 'PUESTO', cat: 'ANALISTA', tab: 'ANALISTA SR' }] }],
};
assert('una corrida guardada antes de esta versión no rompe la pantalla: no arma fichas',
  buildFichasCatXEmpleados(corridaVieja).length === 0);

// ── El semáforo no lo toca nada de esto ────────────────────────────────────

const sCampos = summarizeCatXEmpleados(rCampos);
assert('cat_x_empleados: los motivos cuentan los mismos casos que el control', motivosNoCoinciden('cat_x_empleados', rCampos, sCampos) === null);
assert('la unidad del semáforo sigue siendo el legajo',
  sCampos.unit === 'legajo');

assert('y unitsWithDiff sigue contando legajos, no campos ni filas de la planilla',
  sCampos.unitsWithDiff === rCampos.summary.missingInTabCount
    + rCampos.summary.missingInCatCount + rCampos.summary.fieldDiscrepancyCount
  && sCampos.unitsWithDiff === 6,
  String(sCampos.unitsWithDiff));

// ── Verde sólo si se compararon los tres campos ────────────────────────────
//
// Las columnas de puesto, centro de costo y departamento del Tabulado son
// opcionales: si una se llama distinto y nadie la asigna, no se mira. Antes el
// control salía en verde y decía "campos verificados" igual.

const iguales = PLANTEL.map(([id, ap, no]) => ({
  Legajo: id, Apellido: ap, Nombre: no, Puesto: 'ANALISTA', CC: 'ADMINISTRACION', Depto: 'SOPORTE', F_BAJA: '',
}));
const sTodo = summarizeCatXEmpleados(runCatXEmpleados(iguales, tabCampos, mappingCampos));
assert('con los tres campos comparados y todo igual, sale en verde y no avisa nada',
  semaforoTierOf(sTodo) === 'ok' && !sTodo.warnText && /verificados/.test(sTodo.contextNote), sTodo.headline);

const sinCols = (...keys) => ({ ...mappingCampos,
  tab: Object.fromEntries(Object.entries(mappingCampos.tab).filter(([k]) => !keys.includes(k))) });
const sSinCc = summarizeCatXEmpleados(runCatXEmpleados(iguales, tabCampos, sinCols('ccColumn')));
assert('sin la columna de centro de costo asignada no sale en verde: amarillo',
  semaforoTierOf(sSinCc) === 'warn' && sSinCc.unitsWithDiff === 0);
assert('…y el titular y la nota nombran el campo que faltó',
  /Sin comparar: Centro de costo/.test(sSinCc.headline) && /Sin comparar: Centro de costo/.test(sSinCc.contextNote),
  `${sSinCc.headline} | ${sSinCc.contextNote}`);

const sSinNinguna = summarizeCatXEmpleados(
  runCatXEmpleados(catCampos, tabCampos, sinCols('puestoColumn', 'ccColumn', 'deptoColumn')));
assert('sin ninguna de las tres: amarillo, y nunca dice que los campos están verificados',
  semaforoTierOf(sSinNinguna) === 'warn' && !/campos.*verificados/.test(sSinNinguna.contextNote));
assert('…ni muestra "0 discrepancias de campo", porque no miró ninguno',
  !sSinNinguna.insights.some(i => i.label === 'Discrepancias de campo'));

const deOtraEmpresa = tabCampos.map(r => ({ ...r, Legajo: `9${r.Legajo}` }));
const sNadie = summarizeCatXEmpleados(runCatXEmpleados(iguales, deOtraEmpresa, mappingCampos));
assert('si ningún empleado coincide sale "Sin controlar", no rojo con toda la nómina',
  semaforoTierOf(sNadie) === 'unchecked' && /Ningún empleado coincide/.test(sNadie.headline), sNadie.headline);

const sSueltos = summarizeCatXEmpleados(runCatXEmpleados(iguales.slice(0, 4), tabCampos.slice(2), mappingCampos));
assert('el que está en un solo archivo cuenta como diferencia y también en el total: 4 de 6, nunca más que el total',
  sSueltos.unitsWithDiff === 4 && sSueltos.unitsTotal === 6, `${sSueltos.unitsWithDiff}/${sSueltos.unitsTotal}`);

const sVieja = summarizeCatXEmpleados(corridaVieja);
assert('una corrida vieja, que no guardó qué campos se compararon, no recibe un aviso inventado',
  !sVieja.warnText && !sVieja.semaforoFloor && !sVieja.sinControlar && sVieja.unitsTotal === 2);

// ── Las bajas se cruzan igual que el resto (D-237) ────────────────────────

const conBaja = [...iguales.slice(0, 2), { ...iguales[2], F_BAJA: '15/03/2026' }];
const rBaja = runCatXEmpleados(conBaja, tabCampos.slice(0, 3), mappingCampos);
const suma = (grupos, lado) => grupos.reduce((t, g) => t + g[lado], 0);
assert('una baja que liquidó cuenta en los dos totales y no da diferencia',
  rBaja.summary.catTotal === 3 && rBaja.summary.tabTotal === 3 && rBaja.summary.diff === 0
  && rBaja.matchedCount === 3 && semaforoTierOf(summarizeCatXEmpleados(rBaja)) === 'ok');
assert('…y entra en las cantidades por puesto y por centro de costo, de los dos lados',
  [rBaja.byPuesto, rBaja.byCC].every(g => suma(g, 'catCount') === 3 && suma(g, 'tabCount') === 3));
assert('…y el titular dice cuántas bajas hay',
  /EE x CATEG: 3 \(1 con fecha de baja\) · Tabulado: 3 ·/.test(summarizeCatXEmpleados(rBaja).headline),
  summarizeCatXEmpleados(rBaja).headline);

const rBajaCampo = runCatXEmpleados([...conBaja.slice(0, 2), { ...conBaja[2], Puesto: 'SUPERVISOR' }],
  tabCampos.slice(0, 3), mappingCampos);
assert('a una baja también se le compara el puesto',
  rBajaCampo.fieldDiscrepancies.length === 1 && rBajaCampo.fieldDiscrepancies[0].id === '3');

const rBajaSinTab = runCatXEmpleados(conBaja, tabCampos.slice(0, 2), mappingCampos);
assert('una baja que no está en el Tabulado sale como caso, con su fecha',
  rBajaSinTab.missingInTab.length === 1 && rBajaSinTab.missingInTab[0].fBaja === '15/03/2026'
  && /baja el 15\/03\/2026/.test(buildFichasCatXEmpleados(rBajaSinTab)[0].body.conclusion.text));

const sAntesD237 = summarizeCatXEmpleados({ ...rBaja,
  summary: { ...rBaja.summary, catTotal: undefined, catActivos: 2, tabBajas: 1 } });
assert('una corrida guardada antes de D-237 sigue diciendo que no contó las bajas',
  /activos: 2 · Tabulado: 3 \(1 de baja en Rep. Categ., no se cuenta\)/.test(sAntesD237.headline), sAntesD237.headline);

const rRepetido = runCatXEmpleados([iguales[0], iguales[0]], tabCampos.slice(0, 1), mappingCampos);
assert('un legajo repetido en Rep. Categ. cuenta una vez',
  rRepetido.summary.catActivos === 1 && rRepetido.summary.diff === 0);

// El que reingresó está dos veces en el reporte: la baja vieja y la fila activa.
const reingreso = [{ ...iguales[0], F_BAJA: '15/03/2020' }, ...iguales.slice(0, 2)];
const rReingreso = runCatXEmpleados(reingreso, tabCampos.slice(0, 2), mappingCampos);
assert('un reingreso no da diferencia neta ni falta en ningún archivo',
  rReingreso.summary.diff === 0 && rReingreso.summary.catBajas === 0 && rReingreso.summary.catTotal === 2
  && rReingreso.summary.missingInTabCount === 0 && rReingreso.summary.missingInCatCount === 0);
assert('…y se cuenta de los dos lados en la distribución por puesto y por centro de costo',
  [...rReingreso.byPuesto, ...rReingreso.byCC].every(g => g.catCount === g.tabCount),
  JSON.stringify(rReingreso.byPuesto));

// ── La fecha de alta es la del archivo ─────────────────────────────────────

const rAltas = runCatXEmpleados([...iguales.slice(0, 1), { ...iguales[1], F_ALTA: 46082 }], tabCampos.slice(0, 1),
  { ...mappingCampos, cat: { ...mappingCampos.cat, fAltaColumn: 'F_ALTA' } });
assert('un alta del 01/03/2026 guardada como fecha de Excel no sale 28/02/2026',
  rAltas.missingInTab[0].fAlta === '01/03/2026', rAltas.missingInTab[0].fAlta);

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail > 0) process.exit(1);
