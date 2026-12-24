// Contrato del freno de datos sensibles (scripts/check-datos-sensibles.mjs) y
// del hook que no deja saltearlo (scripts/hook-sin-no-verify.mjs). Los datos de
// acá son inventados: el archivo está en la ALLOWLIST del chequeo.

import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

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

assert('legajo como lo trae un archivo', frena('"legajo": "1234"') && frena("legajo: 1234") && frena('Legajo: 1234') && frena('"nroLegajo": 1234'));
assert('legajo con #, = o abreviado', frena('Legajo #1234') && frena('legajo=1234') && frena('Leg. 1234') && frena('Leg. N° 1234') && frena('**Legajo:** 1234'));
assert('CUIL con espacios, con puntos o con el DNI con puntos', frena('CUIL 20 12345678 3') && frena('20.12345678.3') && frena('20-12.345.678-3'));
assert('DNI con puntos o sin puntos', frena('DNI 12.345.678') && frena('D.N.I. N° 12.345.678') && frena('"dni": "12345678"'));
assert('un respaldo de la base', frena('{"kind":"controles-nomina-backup","tables":{}}'));
assert('una corrida exportada', frena('{\n  "app": "Controles Nómina",\n  "controles": []\n}'));

// Lo que no tiene que frenar
assert('el caso nombrado por lo que le pasa', !frena('el legajo con doble quincena no cierra'));
assert('un float de JS no es un CUIT', !frena('0.1+0.2=0.30000000004'));
assert('un número largo que no arranca como CUIT', !frena('id 12345678901'));
assert('la casilla de contacto del estudio', !frena('info_ar@bhidalgo.com.ar'));
assert('la firma noreply de un commit', !frena('Co-Authored-By: Claude <noreply@anthropic.com>'));
assert('una ruta de ejemplo con <tu-usuario>', !frena('C:\\Users\\<tu-usuario>\\.claude'));
assert('un importe con puntos no es un DNI', !frena('el neto da 12.345.678 y el bruto 20 millones'));
assert('una cantidad de legajos no es un legajo', !frena('25 legajos (21,6 % de los casos)') && !frena('legajos: 5'));
assert("el '007' y el '12-B' con que se explica cómo se comparan", !frena("los legajos '007' y '7'") && !frena("un legajo `'12-B'`"));
assert('una casilla de un dominio de ejemplo', !frena('contacto@ejemplo.test') && !frena('a@example.com'));
assert('el nombre del formato del respaldo, en el código', !frena("kind: 'controles-nomina-backup',"));
assert('un concepto ancla', !frena('neto 9000, Ganancias 5010'));

// El hook de Claude Code
assert('hook: frena commit --no-verify', hook('git commit --no-verify -m x') === 2);
assert('hook: frena commit -n', hook('git commit -nm x') === 2);
assert('hook: frena push --no-verify', hook('git push --no-verify origin x') === 2);
assert('hook: frena apuntar los hooks a otro lado', hook('git config core.hooksPath /dev/null') === 2);
assert('hook: frena la opción abreviada o entre comillas', hook('git commit --no-verif -m x') === 2 && hook('git push "--no-verify"') === 2);
assert('hook: frena cambiar la carpeta de hooks sólo para un comando', hook('git -c core.hooksPath=/dev/null commit -m x') === 2
  && hook("git -c 'core.hooksPath=/dev/null' commit -m x") === 2 && hook('git -c "core.hookspath=/tmp/a b" push') === 2
  && hook('git -c \\\n core.hooksPath= commit -m x') === 2 && hook('git --config-env=core.hooksPath=NADA commit -m x') === 2);
assert('hook: frena cambiarla con variables', hook('GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.hooksPath GIT_CONFIG_VALUE_0=/dev/null git commit -m x') === 2
  && hook('export GIT_CONFIG_KEY_0=core.hooksPath; git commit -m x') === 2);
assert('hook: hablar de la carpeta de hooks en el mensaje no cuenta', hook('git commit -m "core.hooksPath=.x"') === 0 && hook("git commit -m 'usa git -c core.hooksPath=x'") === 0);
assert('hook: una opción -n de otro comando no cuenta', hook('git commit -m x\nhead -n 3 a.md') === 0);
assert('hook: deja un commit normal', hook('git add . && git commit -m "fix: x"') === 0);
assert('hook: lo que dice el mensaje no cuenta', hook('git commit -m "sin -n ni --no-verify"') === 0);
assert('hook: deja instalar los hooks', hook('git config core.hooksPath .githooks') === 0);
assert('hook: deja un push normal', hook('git push -u origin claude/x') === 0);

// ── Sobre un repo de verdad ──────────────────────────────────────────────────
// Cada caso parte de un repo descartable limpio, con los mismos hooks.
const RAIZ = process.cwd();
const CHEQUEO = resolve('scripts/check-datos-sensibles.mjs');
// Si este test corre adentro de un hook, git ya dejó variables que apuntan al repo de verdad.
const ENV = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
Object.assign(ENV, { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null', GIT_AUTHOR_NAME: 'x', GIT_AUTHOR_EMAIL: 'x@example.com', GIT_COMMITTER_NAME: 'x', GIT_COMMITTER_EMAIL: 'x@example.com' });
const CUIL = 'SANGUINETTI 20-12345678-3\n';
const correr = (cwd, cmd, ...args) => spawnSync(cmd, args, { cwd, encoding: 'utf8', env: ENV });

function enRepo(prueba) {
  const dir = mkdtempSync(join(tmpdir(), 'chequeo-'));
  const repo = {
    dir,
    git: (...args) => correr(dir, 'git', ...args),
    escribir: (file, contenido) => { mkdirSync(dirname(join(dir, file)), { recursive: true }); writeFileSync(join(dir, file), contenido); },
    /** Deja el archivo en stage, aunque esté ignorado. */
    preparar: (file, contenido) => { repo.escribir(file, contenido); repo.git('add', '-f', '--', file); },
    commit: (msg = 'x') => { const r = repo.git('-c', 'core.hooksPath=/dev/null', 'commit', '-qm', msg); if (r.status) throw new Error(r.stderr); return repo.git('rev-parse', 'HEAD').stdout.trim(); },
    chequear: (...args) => correr(dir, 'node', CHEQUEO, ...args),
  };
  try {
    repo.git('init', '-q', '-b', 'main', '.');
    repo.preparar('base.md', 'base\n');
    repo.base = repo.commit();
    return prueba(repo);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
const alCommitear = (file, contenido) => enRepo((r) => { r.preparar(file, contenido); return r.chequear(); });

assert('al commitear: un archivo limpio pasa', alCommitear('notas.md', 'todo bien\n').status === 0);
assert('al commitear: un CUIL frena', alCommitear('nomina.txt', CUIL).status === 1);
assert('al commitear: también con acento, eñe, espacios o comillas en el nombre',
  ['nómina.txt', 'año nuevo/liquidación final.txt', 'con "comillas".txt'].every((f) => { const r = alCommitear(f, CUIL); return r.status === 1 && r.stderr.includes(f); }));
assert('al commitear: planillas, también con acento', ['Liquidación.xlsx', 'tabulado.xlsb', 'tabulado.ods', 'TAB.XLS'].every((f) => alCommitear(f, 'x').status === 1));
assert('al commitear: documentos, comprimidos y bases', ['recibo.pdf', 'tabulado.zip', 'nota.docx', 'base.mdb', 'base.accdb', 'mail.msg'].every((f) => alCommitear(f, 'x').status === 1));
assert('al commitear: una captura pasa, y un binario que no es imagen frena',
  alCommitear('captura.png', Buffer.from([137, 80, 0, 1])).status === 0 && alCommitear('export', Buffer.from([80, 75, 0, 1])).status === 1);
assert('al commitear: un "Texto Unicode" de Excel se lee igual', alCommitear('nomina.txt', Buffer.from(`\ufeff${CUIL}`, 'utf16le')).status === 1);
assert('al commitear: el dato en el nombre del archivo frena, y no se muestra entero', (() => { const r = alCommitear('recibo 20-12345678-3.md', 'x'); return r.status === 1 && !r.stderr.includes('12345678'); })());
assert('al commitear: borrar un archivo con datos se puede', enRepo((r) => { r.preparar('a.txt', CUIL); r.commit(); r.git('rm', '-q', 'a.txt'); return r.chequear().status === 0; }));
assert('al commitear: cuenta lo preparado, no lo que quedó en la carpeta',
  enRepo((r) => { r.preparar('a.md', CUIL); r.escribir('a.md', 'limpio\n'); return r.chequear().status === 1; })
  && enRepo((r) => { r.preparar('a.md', 'limpio\n'); r.escribir('a.md', CUIL); return r.chequear().status === 0; }));

assert('al subir: lo agregado en un commit y borrado en el siguiente frena, y dice en qué commit', enRepo((r) => {
  r.preparar('nómina.md', CUIL); const sha = r.commit();
  r.git('rm', '-q', 'nómina.md'); r.commit();
  const res = r.chequear('--rango', r.base, 'HEAD');
  return res.status === 1 && res.stderr.includes(`commit ${sha.slice(0, 7)} · nómina.md:1`);
}));
assert('al subir: el mensaje de un commit frena', enRepo((r) => { r.preparar('a.md', 'x'); r.commit('arreglo el legajo 1234'); return r.chequear('--rango', r.base, 'HEAD').status === 1; }));
assert('al subir: lo que se agrega al unir dos ramas también se mira', enRepo((r) => {
  r.git('checkout', '-qb', 'otra'); r.preparar('b.md', 'b'); r.commit();
  r.git('checkout', '-q', 'main'); r.preparar('c.md', 'c'); const antes = r.commit();
  r.git('merge', '-q', '--no-commit', '--no-ff', 'otra'); r.preparar('d.md', CUIL); r.commit('une');
  return r.chequear('--rango', antes, 'HEAD').status === 1;
}));
assert('un commit que no existe frena: no se da por limpio', enRepo((r) => r.chequear('--rango', 'nohay', 'HEAD').status === 1));
assert('un archivo que no existe frena: no se da por limpio', enRepo((r) => r.chequear('nohay.md').status === 1));
assert('un enlace a otro repositorio frena: no se puede leer', enRepo((r) => {
  r.git('update-index', '--add', '--cacheinfo', `160000,${r.base},otro`);
  return r.chequear().status === 1;
}));
assert('--todo mira todos los archivos del commit', enRepo((r) => {
  const limpio = r.chequear('--todo').status === 0;
  r.preparar('año.md', CUIL); r.commit();
  return limpio && r.chequear('--todo').status === 1;
}));

// El hook pre-push, contra un servidor de mentira.
assert('pre-push: frena la rama con un dato y deja pasar la limpia', enRepo((r) => {
  r.git('init', '-q', '--bare', 'servidor.git');
  r.git('remote', 'add', 'origin', join(r.dir, 'servidor.git'));
  r.escribir('scripts/check-datos-sensibles.mjs', readFileSync(CHEQUEO));
  r.escribir('hooks/pre-push', readFileSync(join(RAIZ, '.githooks/pre-push'), 'utf8').replace(/\r\n/g, '\n'));
  chmodSync(join(r.dir, 'hooks/pre-push'), 0o755);
  r.git('config', 'core.hooksPath', 'hooks');
  const limpia = r.git('push', '-q', 'origin', 'main').status;
  r.git('checkout', '-qb', 'nueva');
  r.preparar('nómina.md', CUIL); r.commit();
  r.git('rm', '-q', 'nómina.md'); r.commit();
  const conDato = r.git('push', '-q', 'origin', 'nueva').status;
  const borrar = (r.git('checkout', '-q', 'main'), r.git('push', '-q', 'origin', 'main:vieja'), r.git('push', '-q', 'origin', ':vieja').status);
  return limpia === 0 && conDato !== 0 && borrar === 0;
}));

// El registro de CI es público: ningún mensaje repite el dato entero.
const salida = (texto) => spawnSync('node', ['scripts/check-datos-sensibles.mjs', '--texto', 'prueba'], { input: texto, encoding: 'utf8' }).stderr;
const mensajes = salida('CUIL 20-12345678-3\ncbu 0000003100010000000001\nlegajo 1234\nerviti@empresa.com.ar\nC:\\Users\\ErvitiW\\x\n/Users/ErvitiW/x\nDNI 12.345.678');
assert('los mensajes dicen dónde está, sin repetir el dato entero', /prueba:1 -> 20-•+-•/.test(mensajes) && /prueba:7/.test(mensajes)
  && !/12345678|0003100010|1234|empresa\.com|erviti|345\.678/i.test(mensajes));

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail) process.exit(1);
