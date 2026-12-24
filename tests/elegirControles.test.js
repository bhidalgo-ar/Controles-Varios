// Los grupos del Paso 1 y qué controles vienen marcados (D-164).
globalThis.document = { addEventListener: () => {} };
const { GRUPOS_DE_CONTROLES, grupoDelControl, enGrupos, losDeLaUltimaVez } = await import('./js/controls/elegirControles.js');
const { CONTROL_REGISTRY } = await import('./js/controls/registry.js');
const { GUIDE_CONTENT } = await import('./js/guide/content.js');

let ok = 0;
function assert(nombre, cond, det) {
  if (!cond) { console.error(`✗ ${nombre}`, JSON.stringify(det)); process.exit(1); }
  ok++;
}

const delAsistente = Object.values(CONTROL_REGISTRY).filter(c => !c.paquete).map(c => c.id);
const enLista = GRUPOS_DE_CONTROLES.flatMap(([, ids]) => ids);
assert('cada control del asistente está en un grupo y en uno solo',
  delAsistente.every(id => enLista.filter(x => x === id).length === 1), delAsistente.filter(id => enLista.filter(x => x === id).length !== 1));
assert('ningún grupo nombra un control que no existe', enLista.every(id => delAsistente.includes(id)), enLista.filter(id => !delAsistente.includes(id)));
assert('cada control visible tiene su frase de qué mira', delAsistente.filter(id => !CONTROL_REGISTRY[id].hidden).every(id => GUIDE_CONTENT[id]?.crosses.sentence));

assert('uno que nadie agrupó no desaparece', grupoDelControl('nuevo') === 'Otros');
assert('los grupos salen en orden y sin vacíos', JSON.stringify(enGrupos(['nuevo', 'rend_x_ee', 'nr', 'brutos'], x => x))
  === JSON.stringify([['Sueldos y conceptos', ['brutos', 'nr']], ['Costos y contabilidad', ['rend_x_ee']], ['Otros', ['nuevo']]]));

const disponibles = ['brutos', 'nr', 'gs_pers'];
const c = (period, ...selectedControls) => ({ period, selectedControls });
const ultima = (...corridas) => losDeLaUltimaVez(corridas, '2026-12', disponibles);
assert('junta todas las corridas del mes anterior', ultima(c('2026-11', 'nr'), c('2026-11', 'brutos'), c('2026-10', 'gs_pers')).ids.join() === 'brutos,nr');
assert('si el mes pasado no hubo, el último que hubo', ultima(c('2026-09', 'gs_pers'), c('2026-08', 'nr')).period === '2026-09');
assert('lo de este mes y lo de un mes posterior no cuenta', ultima(c('2026-12', 'nr'), c('2027-01', 'nr')) === null);
assert('uno que ya no se le ofrece no se marca', ultima(c('2026-11', 'brutos', 'viejo')).ids.join() === 'brutos');
assert('un mes que sólo corrió el paquete no tapa al anterior', ultima(c('2026-11', 'm4p_netos'), c('2026-10', 'nr')).period === '2026-10');
assert('sin historial no hay nada marcado', ultima() === null);
console.log(`elegirControles: ${ok} ok`);
