// sinCorrer.test.js — Cerrar la pestaña avisa sólo si hay algo cargado que no se corrió (D-216).
let ok = 0, fail = 0;
function assert(desc, cond) { if (cond) { console.log('✓', desc); ok++; } else { console.error('✗', desc); fail++; } }

let alCerrar = null;
globalThis.addEventListener = (tipo, fn) => { if (tipo === 'beforeunload') alCerrar = fn; };
const { marcarCorridos, vigilarSinCorrer, quedaSinCorrer } = await import('./js/ui/sinCorrer.js');
const avisa = () => { let freno = false; alCerrar({ preventDefault() { freno = true; } }); return freno; };

assert('sin ninguna pantalla de carga no avisa', !avisa());
const root = { isConnected: true };
const tab = { fileName: 'tabulado.xlsx' }, otro = { fileName: 'brutos.xlsx' };
let cargados = [null, undefined];
vigilarSinCorrer(root, () => cargados);
assert('con la pantalla abierta y nada cargado no avisa', !avisa());
cargados = [tab];
assert('con un archivo cargado y sin correr, avisa', avisa());
marcarCorridos([tab, null]);
assert('después de correrlo no avisa', !avisa());
cargados = [tab, otro];
assert('si se suma otro, vuelve a avisar', avisa());
root.isConnected = false;
assert('en otra pantalla no avisa', !quedaSinCorrer());

console.log(`\n${ok} ok, ${fail} falla(s)`);
if (fail) process.exit(1);
