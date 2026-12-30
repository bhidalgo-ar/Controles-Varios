// En qué etapa del Detalle va cada control (D-219).
globalThis.document = { addEventListener: () => {} };
const { ETAPAS, etapaDe, enEtapas, ordenadosPorEtapa, temaDe, coincideControl } = await import('./js/controls/etapas.js');
const { CONTROL_REGISTRY } = await import('./js/controls/registry.js');

let ok = 0;
function assert(nombre, cond, det) {
  if (!cond) { console.error(`✗ ${nombre}`, JSON.stringify(det)); process.exit(1); }
  ok++;
}

const todos = Object.keys(CONTROL_REGISTRY);
const enLista = ETAPAS.flatMap(e => e.temas.flatMap(([, ids]) => ids));
assert('cada control está en un tema y en uno solo', todos.every(id => enLista.filter(x => x === id).length === 1), todos.filter(id => enLista.filter(x => x === id).length !== 1));
assert('ningún tema nombra un control que no existe', enLista.every(id => todos.includes(id)), enLista.filter(id => !todos.includes(id)));

const r = enEtapas(['m4p_netos', 'm4p_aportes', 'nuevo', 'm4p_dotacion', 'm4p_sobregiros'], x => x);
assert('las tres etapas salen siempre, en orden', r.map(e => e.nombre).join() === 'Pre nómina,Nómina,Post nómina');
assert('la que no tiene controles sale vacía', r[2].items.length === 0 && r[2].temas.length === 0);
assert('los temas van en el orden de la lista y los controles en el que traen', JSON.stringify(r[1].temas)
  === JSON.stringify([['Aportes y contribuciones', ['m4p_aportes']], ['Netos', ['m4p_netos', 'm4p_sobregiros']], ['Otros', ['nuevo']]]), r[1].temas);
assert('uno que nadie ubicó no desaparece', etapaDe('nuevo') === 'nomina');
assert('la lista va por momento de la nómina, y adentro de cada uno en el orden que trae', ordenadosPorEtapa(['m4p_bancarios', 'm4p_netos', 'm4p_dotacion', 'nuevo', 'm4p_aportes', 'm4p_novedades'], x => x).join()
  === 'm4p_dotacion,m4p_novedades,m4p_netos,nuevo,m4p_aportes,m4p_bancarios');
const halla = (q) => todos.filter(id => coincideControl(q, { id, label: CONTROL_REGISTRY[id].label }));
assert('el buscador encuentra por el comienzo de cualquier palabra, sin tildes ni mayúsculas', halla('DOTACION').includes('m4p_dotacion') && halla('var net').includes('m4p_netos') && !halla('var net').includes('m4p_dotacion'), halla('var net'));
assert('«IG» trae los de Ganancias y ninguno más', halla('ig').length > 3 && halla('ig').every(id => temaDe(id) === 'Ganancias'), halla('ig'));
assert('algo que no existe no trae nada, y sin escribir están todos', !halla('zzz').length && halla(' ').length === todos.length);
console.log(`etapas: ${ok} ok`);
