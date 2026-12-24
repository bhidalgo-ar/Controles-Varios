// comparar-versiones.mjs — Qué cambia en los resultados reales antes de subir un cambio (D-151)
//
// Corre los controles del Paquete Meta4 con dos versiones de la app sobre los
// mismos paquetes y muestra sólo lo que cambió: qué legajos se marcan ahora,
// cuáles dejaron de marcarse y qué dato es distinto. Se usa en la PC donde están
// los paquetes, antes de mergear un cambio que toque un cálculo.
//
//   node scripts/comparar-versiones.mjs <carpeta> --salida <archivo.xlsx> [--antes <versión>] [--despues <versión>]
//
// - <carpeta>: un paquete, o una carpeta que los tenga adentro (a cualquier nivel).
// - --antes: la versión con la que se compara. Por defecto, la publicada (origin/main).
// - --despues: la versión nueva. Por defecto, esta carpeta como está ahora,
//   incluso con cambios sin commitear.
// - --salida: el Excel con el detalle. Lleva legajos e importes de clientes: tiene
//   que quedar FUERA del repo. Por consola salen sólo conteos.
//
// Cada versión usa sus controles, sus lectores y su seed (`corredorDeVersion.mjs`).
// Los controles que piden un archivo del período (planilla del cliente, archivo del
// banco, SIRADIG) lo toman de las subcarpetas `planilla`, `acreditacion` y `siradig`
// del paquete; sin ellas no se prueban, y el informe lo dice.
//
// Termina con código 1 si algún paquete no se pudo comparar o si no se probó nada.

import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { CAMBIOS, compararCorridas, compararLectura, problemasDelPaquete } from './compararCorridas.mjs';

const ejecutar = promisify(execFile);
const RAIZ_REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CORREDOR = join(RAIZ_REPO, 'scripts', 'corredorDeVersion.mjs');
const DEL_PERIODO = ['planilla', 'acreditacion', 'siradig'];
const PREFIJO = 'comparar-versiones-';

function salir(msg) {
  console.error(msg);
  process.exit(1);
}

function leerArgs(argv) {
  const pos = [];
  const op = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) { pos.push(argv[i]); continue; }
    const nombre = argv[i].slice(2);
    if (!['antes', 'despues', 'salida'].includes(nombre)) salir(`No conozco la opción --${nombre}.`);
    if (argv[i + 1] === undefined || argv[i + 1].startsWith('--')) salir(`Falta el valor de --${nombre}.`);
    op[nombre] = argv[++i];
  }
  if (pos.length !== 1 || !op.salida) {
    salir('Uso: node scripts/comparar-versiones.mjs <carpeta con paquetes> --salida <archivo.xlsx> [--antes <versión>] [--despues <versión>]');
  }
  return { carpeta: resolve(pos[0]), salida: resolve(op.salida), antes: op.antes || null, despues: op.despues || null };
}

const args = leerArgs(process.argv.slice(2));
if (!existsSync(dirname(args.salida))) salir(`No existe la carpeta donde guardar el Excel: ${dirname(args.salida)}.`);
// Con la ruta real: la carpeta puede ser un enlace que termina adentro del repo.
const rel = relative(realpathSync(RAIZ_REPO), join(realpathSync(dirname(args.salida)), basename(args.salida)));
if (rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel)) salir(`El Excel no puede quedar dentro del repo (${args.salida}): lleva legajos e importes de un cliente y el repo es público.`);
if (!/\.xlsx$/i.test(args.salida)) salir('El archivo de --salida tiene que terminar en .xlsx.');
if (existsSync(args.salida)) salir(`Ya existe ${args.salida}: elegí otro nombre, así no se pisa.`);
if (!existsSync(args.carpeta) || !statSync(args.carpeta).isDirectory()) salir(`No existe la carpeta ${args.carpeta}.`);
if (!existsSync(join(RAIZ_REPO, 'node_modules', 'exceljs'))) salir('Faltan las librerías: corré "npm install" en la carpeta del repo y volvé a probar.');

// ── Los paquetes ────────────────────────────────────────────────────────────

const { PAQUETE_TABLAS } = await import('../js/parsers/meta4PaqueteParser.js');
const esTabla = (n) => /\.csv$/i.test(n) && n.replace(/\.csv$/i, '').toLowerCase() in PAQUETE_TABLAS;

const paquetes = [];
const fallas = [];
(function buscar(dir) {
  const nombre = relative(args.carpeta, dir) || basename(dir);
  let entradas;
  try { entradas = readdirSync(dir).map(n => ({ n, dir: statSync(join(dir, n)).isDirectory() })); }
  catch (err) { fallas.push({ paquete: nombre, version: 'las dos', motivo: `no se pudo abrir la carpeta (${err.code || 'error'})` }); return; }
  const archivos = entradas.filter(e => !e.dir).map(e => e.n);
  const tablas = archivos.some(esTabla);
  const resumen = archivos.some(n => n.toLowerCase() === 'resumen.json');
  if (tablas && resumen) paquetes.push({ ruta: dir, nombre });
  // Lo que parece un paquete y no se usa, se dice.
  else if (tablas) fallas.push({ paquete: nombre, version: 'las dos', motivo: 'tiene tablas de Meta4 pero no resumen.json: no se sabe de qué cliente y mes es' });
  else if (resumen) fallas.push({ paquete: nombre, version: 'las dos', motivo: 'tiene resumen.json pero ninguna tabla' });
  else if (!entradas.length && dir !== args.carpeta) fallas.push({ paquete: nombre, version: 'las dos', motivo: 'la carpeta está vacía' });
  for (const e of entradas) {
    if (e.dir && !((tablas || resumen) && DEL_PERIODO.includes(e.n.toLowerCase()))) buscar(join(dir, e.n));
  }
})(args.carpeta);
if (!paquetes.length && !fallas.length) salir(`No encontré ningún paquete en ${args.carpeta}: busco carpetas con las tablas de Meta4 en CSV y un resumen.json.`);

// ── Limpieza ────────────────────────────────────────────────────────────────
// Las corridas intermedias llevan legajos: no quedan en la PC, tampoco si se
// corta a mitad de camino. Al arrancar se borra lo que haya quedado de una
// corrida que se cerró de golpe (más de una hora, por si hay otra andando).

try { execFileSync('git', ['--version'], { stdio: 'ignore' }); }
catch { salir('No encuentro git en esta PC: hace falta para traer la versión anterior.'); }
const git = (...a) => execFileSync('git', ['-C', RAIZ_REPO, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const COPIAS = join(RAIZ_REPO, 'node_modules', '.cache', 'comparar-versiones');
const propias = [];

function borrarCopia(dir) {
  try { git('worktree', 'remove', '--force', join(dir, 'app')); } catch { /* ya no era una copia de git */ }
  rmSync(dir, { recursive: true, force: true });
}
function limpiar() {
  for (const { dir, copia } of propias.splice(0)) {
    try { if (copia) borrarCopia(dir); else rmSync(dir, { recursive: true, force: true }); }
    catch (err) { console.error(`No se pudo borrar ${dir}: borrala a mano${copia ? '' : ', tiene legajos'} (${err.code || err.message}).`); }
  }
}
for (const [base, copia] of [[tmpdir(), false], [COPIAS, true]]) {
  for (const n of existsSync(base) ? readdirSync(base) : []) {
    const dir = join(base, n);
    if (!n.startsWith(PREFIJO) || Date.now() - statSync(dir).mtimeMs < 3600e3) continue;
    if (copia) borrarCopia(dir); else rmSync(dir, { recursive: true, force: true });
  }
}
process.on('exit', limpiar);
// Si se corta la salida (`| head`), el proceso termina ahí mismo y limpia igual.
process.stdout.on('error', () => process.exit(1));
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) {
  try { process.on(s, () => { salir('\nCortado: no se generó el Excel.'); }); } catch { /* esa señal no existe en este sistema */ }
}
function carpetaPropia(base, copia) {
  const dir = mkdtempSync(join(base, PREFIJO));
  propias.push({ dir, copia });
  return dir;
}

// ── Las dos versiones ───────────────────────────────────────────────────────
// La copia de cada versión va adentro de node_modules a propósito: git la ignora
// y encuentra las librerías de esta carpeta sin instalar nada.

const LO_QUE_CUENTA = ['js', 'hya-controles-config.seed.json'];
function traerVersion(version) {
  const sha = version ? resolverVersion(version) : null;
  const huella = (ref) => LO_QUE_CUENTA.map(x => git('rev-parse', `${ref}:${x}`)).join();
  if (!sha) {
    const tocado = git('status', '--porcelain', '--', ...LO_QUE_CUENTA);
    const rama = git('rev-parse', '--abbrev-ref', 'HEAD');
    return { raiz: RAIZ_REPO, sha: git('rev-parse', 'HEAD'), nombre: `esta carpeta (rama ${rama === 'HEAD' ? 'ninguna' : rama}, ${git('rev-parse', '--short', 'HEAD')}${tocado ? ', con cambios sin guardar en git' : ''})`, huella: tocado ? null : huella('HEAD') };
  }
  mkdirSync(COPIAS, { recursive: true });
  const raiz = join(carpetaPropia(COPIAS, true), 'app');
  git('worktree', 'add', '--detach', raiz, sha);
  if (!existsSync(join(raiz, 'js', 'controls', 'meta4Parametros.js'))) throw new Error(`La versión "${version}" es anterior a los parámetros del Paquete Meta4: elegí una más nueva.`);
  return { raiz, sha, nombre: `${version} (${sha.slice(0, 7)}, del ${git('show', '-s', '--format=%cd', '--date=format:%d/%m/%Y', sha)})`, huella: huella(sha) };
}
function resolverVersion(version) {
  try { return git('rev-parse', '--verify', `${version}^{commit}`); }
  catch { throw new Error(`No existe la versión "${version}".`); }
}

async function correr(version, p, archivo) {
  try {
    await ejecutar(process.execPath, [CORREDOR, version.raiz, p.ruta, archivo], { maxBuffer: 1 << 26 });
  } catch (err) {
    let dicho = null;
    try { dicho = JSON.parse(String(err.stderr).trim().split('\n').pop()); } catch { /* se cortó sin poder decir por qué */ }
    const falla = new Error(dicho?.motivo || 'el proceso se cortó sin decir por qué');
    // Un error del código puede traer un legajo en el texto: por consola no sale.
    falla.publico = dicho && !dicho.aviso ? 'el código falló con este paquete; el error está en la hoja "Problemas" del Excel' : falla.message;
    throw falla;
  }
  const corrida = JSON.parse(readFileSync(archivo, 'utf8'));
  rmSync(archivo);
  return corrida;
}

const comparados = [];
const avisos = [];
const avisar = (msg) => { avisos.push(msg); console.log(`Aviso: ${msg}`); };
let antes; let despues;
try {
  if (!args.antes) {
    try { git('fetch', '--quiet', 'origin', 'main'); }
    catch { avisar('no pude consultar la última versión publicada; comparo contra la que esta PC conoce.'); }
  }
  antes = traerVersion(args.antes || 'origin/main');
  despues = traerVersion(args.despues);
  if (antes.huella && antes.huella === despues.huella) {
    throw new Error(`Las dos versiones tienen el mismo código: ${antes.nombre} y ${despues.nombre}. No hay nada que comparar; revisá en qué rama está esta carpeta.`);
  }
  // Lo que la versión nueva no tiene de la anterior sale como cambio, al revés.
  const leFaltan = Number(git('rev-list', '--count', `${despues.sha}..${antes.sha}`, '--', ...LO_QUE_CUENTA));
  if (leFaltan) avisar(`a la versión nueva le faltan ${leFaltan} cambio(s) que la anterior ya tiene, y van a salir mezclados con los suyos. Conviene ponerla al día primero.`);
  console.log(`Antes: ${antes.nombre}\nDespués: ${despues.nombre}\nPaquetes: ${paquetes.length}\n`);
  const temporal = carpetaPropia(tmpdir(), false);
  for (const [i, p] of paquetes.entries()) {
    const corridas = await Promise.allSettled([
      correr(antes, p, join(temporal, `${i}-antes.json`)),
      correr(despues, p, join(temporal, `${i}-despues.json`)),
    ]);
    const mal = corridas.flatMap((c, k) => (c.status === 'rejected' ? [{ paquete: p.nombre, version: k ? 'la nueva' : 'la anterior', motivo: c.reason.message, publico: c.reason.publico }] : []));
    if (mal.length) { fallas.push(...mal); console.log(`${p.nombre}: NO SE PUDO COMPARAR`); continue; }
    const [a, d] = corridas.map(c => c.value);
    const c = { ...p, cliente: d.cliente, cortes: compararCorridas(a, d), lectura: compararLectura(a, d), problemas: problemasDelPaquete(d) };
    comparados.push(c);
    informar(c);
  }
} catch (err) {
  salir(err.message);
}

function contar(legajos) {
  return CAMBIOS.map(x => [x, legajos.filter(l => l.cambio === x).length]).filter(([, n]) => n);
}

// Sólo conteos: ni legajos ni importes por consola.
function informar({ nombre, cliente, cortes, lectura, problemas }) {
  const [completo] = cortes;
  const cambian = cortes.flatMap(x => x.controles.filter(c => c.cambia && !c.yaContado).map(c => ({ ...c, empresa: x.empresa })));
  const quedaron = new Set(cambian.map(c => c.id));
  const sinProbar = completo.controles.filter(c => !quedaron.has(c.id) && c.noProbado).length;
  const iguales = completo.controles.filter(c => !quedaron.has(c.id) && !c.noProbado).length;
  console.log(`${nombre} — cliente ${cliente}${cortes.length > 1 ? `, completo y por cada una de las ${cortes.length - 1} empresas` : ''}`);
  console.log(`  ${quedaron.size} ${quedaron.size === 1 ? 'control' : 'controles'} con cambios · ${iguales} probados y sin cambios · ${sinProbar} SIN PROBAR`);
  for (const c of cambian) {
    const partes = [...contar(c.legajos).map(([x, n]) => `${x.toLowerCase()}: ${n}`), ...(c.otros.length ? [`además cambia: ${c.otros.map(o => (o.que === 'control' ? `el control ${o.despues} en la versión nueva` : o.que)).join(', ')}`] : [])];
    console.log(`  · ${c.nombre}${c.empresa === completo.empresa ? '' : ` (empresa ${c.empresa})`}: ${partes.join(' · ')}`);
  }
  if (lectura.length) console.log(`  · Se lee distinto el paquete: ${lectura.map(l => l.que).join(', ')}`);
  if (problemas.length) console.log(`  · El paquete tiene problemas en las dos versiones o en la nueva: ${problemas.map(l => l.que).join(', ')}`);
}

// ── El Excel ────────────────────────────────────────────────────────────────

const { default: ExcelJS } = await import('exceljs');
const libro = new ExcelJS.Workbook();
function hoja(nombre, columnas, filas) {
  const ws = libro.addWorksheet(nombre, { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = columnas.map(([header, width]) => ({ header, width }));
  ws.getRow(1).font = { bold: true };
  for (const f of filas) ws.addRow(f);
  if (filas.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columnas.length } };
}

const todos = comparados.flatMap(p => p.cortes.flatMap(x => x.controles.map(c => ({ p, empresa: x.empresa, c }))));
const legajos = todos.flatMap(({ p, empresa, c }) => c.legajos.map(l => ({ p, empresa, c, l })));
const otros = [
  ...todos.flatMap(({ p, empresa, c }) => c.otros.map(o => [p.nombre, empresa, c.nombre, o.que, o.antes, o.despues])),
  ...comparados.flatMap(p => p.lectura.map(o => [p.nombre, '', '(lectura del paquete)', o.que, o.antes, o.despues])),
];
const sinProbar = todos.filter(x => x.c.noProbado);
const situacion = (c) => (c.yaContado ? 'cambia (ya contado)' : c.cambia ? 'cambia' : c.noProbado ? 'SIN PROBAR' : 'igual');

hoja('Resumen', [['Dato', 62], ['Valor', 70]], [
  ['Versión anterior', antes.nombre],
  ['Versión nueva', despues.nombre],
  ['Corrido el', new Date().toLocaleString('es-AR')],
  ['Qué cubre', 'Lo que calculan los controles del Paquete Meta4, su titular y sus avisos.'],
  ['Qué NO cubre', 'Otros controles, y cómo se arman las columnas en pantalla y en los archivos que se bajan.'],
  ...avisos.map(x => ['Aviso', x]),
  ['Paquetes comparados', comparados.length],
  ['Paquetes que no se pudieron comparar', new Set(fallas.map(f => f.paquete)).size],
  ['Filas de "Controles" (paquete × empresa × control)', todos.length],
  ['   cambia', todos.filter(x => x.c.cambia).length],
  ['   igual', todos.filter(x => situacion(x.c) === 'igual').length],
  ['   SIN PROBAR (no dicen nada sobre el cambio)', todos.filter(x => situacion(x.c) === 'SIN PROBAR').length],
  ['Filas de "Legajos que cambian" (un legajo cuenta una vez por control)', legajos.length],
  ...CAMBIOS.map(x => [`   ${x}`, legajos.filter(f => f.l.cambio === x).length]),
  ['Filas de "Otros cambios"', otros.length],
]);
hoja('Legajos que cambian', [['Paquete', 34], ['Empresa', 12], ['Control', 34], ['Legajo', 14], ['Qué pasó', 28], ['Antes (lo que difiere)', 60], ['Después (lo que difiere)', 60]],
  legajos.map(({ p, empresa, c, l }) => [p.nombre, empresa, c.nombre, l.legajo, l.cambio, l.antes, l.despues]));
hoja('Otros cambios', [['Paquete', 34], ['Empresa', 12], ['Control', 34], ['Qué cambió', 24], ['Antes', 60], ['Después', 60]], otros);
hoja('Controles', [['Paquete', 34], ['Cliente', 26], ['Empresa', 12], ['Control', 34], ['Situación', 14], ['Por qué no se probó', 60], ['Color antes', 12], ['Color después', 12], ['Miró antes', 11], ['Miró después', 12], ['Marcó antes', 11], ['Marcó después', 13]],
  todos.map(({ p, empresa, c }) => [p.nombre, p.cliente, empresa, c.nombre, situacion(c), c.noProbado || '', c.antes?.color, c.despues?.color, c.antes?.total, c.despues?.total, c.antes?.conAlerta, c.despues?.conAlerta]));
const problemas = [
  ...fallas.map(f => [f.paquete, 'No se pudo comparar', `${f.motivo} (${f.version})`]),
  ...comparados.flatMap(p => p.problemas.map(x => [p.nombre, x.que, x.detalle])),
];
if (problemas.length) hoja('Problemas', [['Paquete', 34], ['Qué', 28], ['Detalle', 110]], problemas);
try { await libro.xlsx.writeFile(args.salida); }
catch (err) { salir(`No se pudo guardar el Excel en ${args.salida} (${err.code || err.message}). Fijate que la carpeta te deje escribir.`); }

const conCambios = legajos.length + otros.length;
const probados = todos.length - sinProbar.length;
const sinCambios = probados ? 'Sin cambios en lo que se probó' : 'NO SE PROBÓ NADA: ningún control llegó a correr, así que no dice nada sobre el cambio';
console.log(`\n${conCambios ? `HAY CAMBIOS: ${contar(legajos.map(x => x.l)).map(([x, n]) => `${x.toLowerCase()}: ${n}`).join(' · ') || 'ningún legajo'} · otros cambios: ${otros.length}` : sinCambios}.`);
if (sinProbar.length) console.log(`Sin probar en ningún paquete: ${nuncaProbados().join(', ') || 'ninguno, todos se probaron en al menos uno'}.`);
if (fallas.length) console.log(`NO SE PUDIERON COMPARAR:\n${[...new Set(fallas.map(f => `  ${f.paquete}: ${f.publico || f.motivo}`))].join('\n')}`);
console.log(`Detalle con legajos e importes, fuera del repo: ${args.salida}`);
if (fallas.length || !probados) process.exitCode = 1;

function nuncaProbados() {
  const probados = new Set(todos.filter(x => !x.c.noProbado).map(x => x.c.id));
  return [...new Map(todos.filter(x => !probados.has(x.c.id)).map(x => [x.c.id, x.c.nombre])).values()];
}
