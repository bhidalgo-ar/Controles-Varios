// En qué grupo del inicio cae un cliente, qué dice su fila y con qué se sigue (D-163).
globalThis.document = { addEventListener: () => {} };
const { estadoDelMes, porDondeEmpieza, tierDelMes } = await import('./js/controls/carteraDelMes.js');
const { clienteParecido, raizDelNombre } = await import('./js/utils/clienteParecido.js');

let ok = 0;
function assert(nombre, cond, det) {
  if (!cond) { console.error(`✗ ${nombre}`, JSON.stringify(det)); process.exit(1); }
  ok++;
}
const r = (tier, isDefinitive = false, unitsWithDiff = tier === 'ok' || tier === 'unchecked' ? 0 : 1) => ({ tier, run: { isDefinitive }, summary: { unitsWithDiff } });
const dice = (rs, hay = true) => { const e = estadoDelMes(rs, hay); return `${e.grupo}|${e.tier}|${e.texto}`; };

for (const [nombre, rs, hay, esperado] of [
  ['sin corridas', [], false, 'empezar|neutral|Sin correr este mes'],
  ['una corrida que no dejó nada', [], true, 'empezar|neutral|Corrida sin resultados'],
  ['un rojo entre verdes', [r('ok'), r('error')], true, 'revision|error|1 control con diferencias'],
  ['de todo un poco', [r('error'), r('error'), r('warn'), r('unchecked'), r('ok')], true, 'revision|error|2 controles con diferencias, 1 dentro del umbral, 1 sin controlar'],
  ['un amarillo que no comparó nada no está dentro del umbral', [r('warn', false, 0)], true, 'revision|warn|1 control sin comparar'],
  ['el que nunca llega al rojo tiene avisos: puede estar muy por encima del umbral', [{ tier: 'warn', run: {}, summary: { unitsWithDiff: 5, unitsTotal: 10, semaforoCeiling: 'warn' } }, r('warn')], true, 'revision|warn|1 control dentro del umbral, 1 con avisos'],
  ['todo verde sin marcar', [r('ok')], true, 'revision|ok|Sin diferencias, falta marcarlo como revisado'],
  ['verde y uno sin controlar no es «Sin diferencias»', [r('ok'), r('unchecked')], true, 'revision|unchecked|1 control sin controlar'],
  ['todo definitivo', [r('ok', true), r('ok', true)], true, 'cerrado|ok|Revisado, 2 controles'],
  ['definitivo con diferencias', [r('error', true), r('ok', true)], true, 'cerrado|error|Revisado, 1 control con diferencias'],
  ['uno solo en borrador deja el mes en revisión', [r('ok', true), r('ok')], true, 'revision|ok|Sin diferencias, falta marcarlo como revisado'],
  ['sólo reportes', [r('neutral')], true, 'revision|neutral|Reportes generados, falta marcarlos como revisados'],
]) assert(nombre, dice(rs, hay) === esperado, dice(rs, hay));
assert('sin resultados el mes no tiene color', tierDelMes([]) === 'neutral');

const meta4 = { code: 'BANFIELD', sourceSystem: 'meta4', ccts: [], attributes: {} };
assert('como la última vez: paquete', porDondeEmpieza(meta4, [{ selectedControls: ['m4p_netos'] }, { selectedControls: ['brutos'] }]) === 'paquete');
assert('como la última vez: controles', porDondeEmpieza(meta4, [{ selectedControls: ['brutos'] }, { selectedControls: ['m4p_netos'] }]) === 'controles');
assert('una corrida de un control que ya no existe no decide', porDondeEmpieza(meta4, [{ selectedControls: ['no_existe'] }, { selectedControls: ['m4p_netos'] }]) === 'paquete');
assert('Axton sin corridas arranca eligiendo controles', porDondeEmpieza({ ...meta4, sourceSystem: 'axton' }, []) === 'controles');
assert('Axton que ya corrió su paquete vuelve a su paquete', porDondeEmpieza({ ...meta4, sourceSystem: 'axton' }, [{ selectedControls: ['m4p_netos'] }]) === 'paquete');
assert('sin historial y sin controles propios va al paquete', porDondeEmpieza(meta4, []) === 'paquete');
assert('sin historial y con un control propio, a elegir', porDondeEmpieza(meta4, [], new Map([['brutos', { status: 'forzado_activo' }]])) === 'controles');

assert('la raíz no mira acentos, sociedad ni puntos', raizDelNombre('Lógistica Banfield S.R.L.') === raizDelNombre('LOGISTICA BANFIELD SRL') && raizDelNombre('Banfield S. A.') === 'BANFIELD', raizDelNombre('Banfield S. A.'));
const lista = [{ name: 'Banfield S.A.' }, { name: 'POP' }, { name: 'Taladro Servicios' }];
assert('el mismo con otra sociedad', clienteParecido('banfield srl', lista)?.name === 'Banfield S.A.');
assert('el que lo contiene', clienteParecido('Banfield Sur', lista)?.name === 'Banfield S.A.');
assert('una sigla corta adentro de otra palabra no es parecida', clienteParecido('Populares', lista) === null);
assert('uno de verdad distinto no avisa', clienteParecido('Peña Azul', lista) === null);
assert('sin nombre no avisa', clienteParecido('  ', lista) === null && clienteParecido('S.A.', lista) === null);
console.log(`carteraDelMes: ${ok} ok`);
