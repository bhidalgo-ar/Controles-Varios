// Contrato del freno de datos sensibles (scripts/check-datos-sensibles.mjs) y
// del hook que no deja saltearlo (scripts/hook-sin-no-verify.mjs). Los datos de
// acá son inventados: el archivo está en la ALLOWLIST del chequeo.

import { spawnSync } from 'node:child_process';

let ok = 0, fail = 0;
function assert(desc, cond) {
  if (cond) { ok++; } else { console.error('✗', desc); fail++; }
}
const frena = (texto) => spawnSync('node', ['scripts/check-datos-sensibles.mjs', '--texto', 'prueba'], { input: texto, encoding: 'utf8' }).status === 1;
const hook = (command) => spawnSync('node', ['scripts/hook-sin-no-verify.mjs'], { input: JSON.stringify({ tool_input: { command } }), encoding: 'utf8' }).status;

// Lo que tiene que frenar
assert('CBU de 22 dígitos', frena('cbu 0000003100010000000001'));
assert('CUIT con guiones', frena('CUIT 30-12345678-1'));
assert('CUIL sin guiones', frena('el CUIL 20123456781 del empleado'));
assert('número de legajo', frena('el legajo 1234 no cierra'));
assert('número de legajo con N°', frena('Legajo N° 77 sin neto'));
assert('casilla de una persona', frena('mandalo a alguien@empresa.com.ar'));
assert('carpeta personal de Windows', frena('C:\\Users\\SanguinettiJ\\Desktop\\x.py'));
assert('carpeta personal de Mac', frena('/Users/erviti/Documents/x.py'));

// Lo que no tiene que frenar
assert('el caso nombrado por lo que le pasa', !frena('el legajo con doble quincena no cierra'));
assert('un float de JS no es un CUIT', !frena('0.1+0.2=0.30000000004'));
assert('un número largo que no arranca como CUIT', !frena('id 12345678901'));
assert('la casilla de contacto del estudio', !frena('info_ar@bhidalgo.com.ar'));
assert('la firma noreply de un commit', !frena('Co-Authored-By: Claude <noreply@anthropic.com>'));
assert('una ruta de ejemplo con <tu-usuario>', !frena('C:\\Users\\<tu-usuario>\\.claude'));
assert('un concepto ancla', !frena('neto 9000, Ganancias 5010'));

// El hook de Claude Code
assert('hook: frena commit --no-verify', hook('git commit --no-verify -m x') === 2);
assert('hook: frena commit -n', hook('git commit -nm x') === 2);
assert('hook: frena push --no-verify', hook('git push --no-verify origin x') === 2);
assert('hook: frena apuntar los hooks a otro lado', hook('git config core.hooksPath /dev/null') === 2);
assert('hook: deja un commit normal', hook('git add . && git commit -m "fix: x"') === 0);
assert('hook: lo que dice el mensaje no cuenta', hook('git commit -m "sin -n ni --no-verify"') === 0);
assert('hook: deja instalar los hooks', hook('git config core.hooksPath .githooks') === 0);
assert('hook: deja un push normal', hook('git push -u origin claude/x') === 0);

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail) process.exit(1);
