// mensajeError.test.js — Un error dice qué hacer, no el texto técnico (D-216).
const { mensajeError, mensajeErrorSeguido } = await import('./js/utils/mensajeError.js');

let ok = 0, fail = 0;
function assert(desc, cond, extra = '') { if (cond) { console.log('✓', desc); ok++; } else { console.error('✗', desc, extra); fail++; } }
const consola = [];
const original = console.error;
const dice = (err) => { console.error = (...a) => consola.push(a.join(' ')); try { return mensajeError(err); } finally { console.error = original; } };
const nombrado = (name, message) => Object.assign(new Error(message), { name });

assert('el de la app pasa tal cual, con mayúscula y punto', dice(new Error('no trae la columna «Legajo»')) === 'No trae la columna «Legajo».');
assert('y si ya termina en punto no se le agrega otro', dice(new Error('Falta la hoja del mes.')) === 'Falta la hoja del mes.');
assert('un Excel cortado', /cortado.*Volvé a bajarlo/.test(dice(new Error("Can't find end of central directory : is this a zip file ?"))));
assert('un Excel con contraseña', /contraseña/.test(dice(new Error('File is password-protected'))));
assert('el navegador no pudo abrir el archivo', /Cerralo si lo tenés abierto/.test(dice(nombrado('NotReadableError', 'x'))));
assert('sin espacio, aunque el motivo venga adentro', /sin espacio/.test(dice(Object.assign(nombrado('AbortError', 'Transaction aborted'), { inner: nombrado('QuotaExceededError', '') }))));
assert('un error de programación no llega a la pantalla', /^Recargá/.test(dice(new TypeError("Cannot read properties of undefined (reading 'no')"))));
assert('ni uno técnico que casualmente trae una palabra en castellano', /^Recargá/.test(dice(new TypeError('legajo.el is not a function'))));
assert('sin error, también dice qué hacer', /^Recargá/.test(dice(undefined)));
consola.length = 0;
dice(new TypeError('SANGUINETTI is not defined'));
assert('la consola dice qué clase de error fue, sin el mensaje, que puede traer un dato', consola.length === 1 && /TypeError/.test(consola[0]) && !/SANGUINETTI/.test(consola[0]), consola);
assert('después de «archivo: » sigue en minúscula', mensajeErrorSeguido(new Error('está vacío')) === 'está vacío.');

console.log(`\n${ok} ok, ${fail} falla(s)`);
if (fail) process.exit(1);
