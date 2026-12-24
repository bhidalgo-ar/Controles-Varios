#!/usr/bin/env node
// Freno para que no entre al repo (que es público) un dato de un empleado o de
// una empresa. No adivina: bloquea patrones que sólo aparecen en datos reales.
// Si algo es un falso positivo, se agrega a ALLOWLIST con el motivo.
//
// Dónde corre (cada capa tapa lo que se le escapa a la anterior):
//   · pre-commit   → los archivos que se están por commitear.
//   · commit-msg   → el mensaje del commit.
//   · pre-push     → los archivos y el mensaje de cada commit que se sube, uno
//                    por uno, aunque se haya commiteado sin hooks o con --no-verify.
//   · CI           → lo mismo sobre el PR, más el título y la descripción.
// Los hooks de git se activan solos con `npm install` (script "prepare") y, en
// una sesión de Claude Code, con el hook SessionStart de .claude/settings.json.
//
// El contenido se lee de git y no de la carpeta: lo que se publica es lo que se
// commiteó, y puede no ser lo que hay ahora en el archivo. Y se mira commit por
// commit porque lo que se agrega en uno y se borra en el siguiente queda igual en
// la historia. Lo que no se puede leer, frena: "no pude mirarlo" no es "está limpio".
//
// Modos:
//   node scripts/check-datos-sensibles.mjs                 lo que está por commitearse
//   node scripts/check-datos-sensibles.mjs a.js b.md       esos archivos, como están en la carpeta
//   node scripts/check-datos-sensibles.mjs --mensaje F     el texto del archivo F (mensaje de commit)
//   node scripts/check-datos-sensibles.mjs --texto ROTULO  el texto que llega por stdin
//   node scripts/check-datos-sensibles.mjs --rango BASE HEAD
//                                                          cada commit de BASE..HEAD, con su mensaje
//   node scripts/check-datos-sensibles.mjs --nuevos HEAD REMOTO
//                                                          cada commit de HEAD que REMOTO todavía no tiene
//   node scripts/check-datos-sensibles.mjs --todo [COMMIT] todos los archivos de ese commit (HEAD)

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

// Archivos que sí pueden estar en el repo aunque matcheen una regla.
const ALLOWLIST = new Set([
  // Plantilla vacía del catálogo de conceptos: no trae datos de nadie.
  'Catalogo_Conceptos_Plantilla.xlsx',
  // Skill del plugin hya-toolkit: CUIT/CBU de ejemplo en docstrings de los
  // validadores (módulo 11 / módulo 10), no son datos de ningún empleado.
  '.claude/skills/payroll-recon-ar/src/parsers/parseCSV.js',
  '.claude/skills/payroll-recon-ar/src/parsers/parseExcel.js',
  '.claude/skills/payroll-recon-ar/src/validators/validateCBU.js',
  '.claude/skills/payroll-recon-ar/src/validators/validateCUIT.js',
  // Tests de los controles que cruzan CBU y CUIT (Acreditaciones, POP
  // Variaciones, Acumuladores de Ganancias, avisos de corrida): necesitan un
  // CBU de 22 dígitos y un CUIT bien formado para ejercitarse. Los de acá son
  // inventados a mano (ceros y dígitos repetidos) y así tienen que quedar
  // (CLAUDE.md § Privacidad). El chequeo sigue activo en el resto de `tests/`:
  // un CBU nuevo en otro archivo de test lo frena igual.
  'tests/acreditacionesControl.test.js',
  'tests/acumuladoresGananciasControl.test.js',
  'tests/exportSinWriterConformidad.test.js',
  'tests/popVariacionesControl.test.js',
  'tests/runWarnings.test.js',
  'tests/e2e/fixtures/popVariaciones.html',
  // Ídem: la ficha de acreditación cruza CBU, así que el fixture necesita un
  // CBU de 22 dígitos para que la pantalla no salga toda en alerta. Los de acá
  // son ceros y dígitos repetidos escritos a mano.
  'tests/e2e/fixtures/acreditaciones.html',
  'tests/e2e/fixtures/acreditacionesFicha.html',
  // CUIL y CUIT inventados a mano (once dígitos repetidos) para ejercitar
  // la pantalla de carga y el respaldo de base.
  'tests/dbBackup.test.js',
  'tests/e2e/fixtures/multiUpload.html',
  // El test de este chequeo: tiene que escribir un dato "real" para probar
  // que se frena.
  'tests/checkDatosSensibles.test.js',
]);

// Archivos que no tiene sentido escanear por contenido (hashes, minificados).
const SKIP_CONTENT = [/^package-lock\.json$/, /^node_modules\//, /^\.git\//];

// Lo único que puede entrar sin que se lea lo que tiene adentro. Una captura de
// pantalla se mira a ojo (CLAUDE.md § Privacidad); de una tipografía no hay qué mirar.
const BINARY_OK = /\.(png|jpe?g|gif|webp|ico|woff2?|ttf|otf)$/i;

// Los tests usan datos inventados por política (CLAUDE.md § Privacidad), así que
// un "legajo 1001" ahí es deliberado. La regla de legajo no aplica a esos archivos.
const SKIP_LEGAJO = [/^tests\//, /^scripts\/check-datos-sensibles\.mjs$/];

// Casillas que no son de una persona: la de contacto del estudio, las de
// ejemplo (example.com y los dominios que terminan en .test, .example o .invalid,
// que no existen) y las "noreply" de las firmas de commit.
const EMAIL_OK = /^(info_ar@bhidalgo\.com\.ar|[^@\s]*noreply[^@\s]*@[^@\s]+|[^@\s]+@(example\.(com|org|net)|[^@\s]+\.(test|example|invalid)))$/i;

const RULES = [
  {
    id: 'planilla-de-cliente',
    // Un export de Meta4/Axton nunca es documentación: es la nómina de alguien.
    path: /\.(xls[xmb]?|xlt[xm]?|ods|ots|fods|numbers|csv|tsv)$/i,
    msg: 'planilla de datos (export de cliente). No va al repo — usá SharePoint.',
  },
  {
    id: 'archivo-cerrado',
    // Recibos, asientos, bases y comprimidos: pueden traer la nómina entera y
    // este chequeo no los sabe abrir.
    path: /\.(pdf|docx?|docm|odt|rtf|pptx?|odp|zip|rar|7z|gz|tgz|tar|bz2|xz|mdb|accdb|dbf|db|sqlite3?|bak|eml|msg|pst)$/i,
    msg: 'documento, comprimido o base de datos: puede traer datos de empleados y acá no se puede mirar adentro. No va al repo — usá SharePoint.',
  },
  {
    id: 'export-de-la-app',
    // El respaldo de la base y el JSON de una corrida (js/db.js, js/ui/runExport.js)
    // llevan legajos, nombres e importes.
    content: /"kind"\s*:\s*"controles-nomina-backup"|"app"\s*:\s*"Controles N(ó|\\u00f3)mina"/i,
    msg: 'es un respaldo o una corrida exportada de la app: lleva datos de empleados. No va al repo.',
  },
  {
    id: 'cbu',
    content: /\b\d{22}\b/,
    msg: 'parece un CBU (22 dígitos seguidos).',
  },
  {
    id: 'cuit',
    content: /(?<![\d.,])\d{2}-?\d{8}-?\d(?![\d]|[.,]\d)/,
    // Once dígitos seguidos también es un CUIT, pero también un número largo
    // cualquiera: sólo se frena si empieza como un CUIT (20, 23, 24, 27, 30, 33, 34).
    filter: (m) => /-/.test(m) || /^(20|23|24|27|30|33|34)/.test(m),
    msg: 'parece un CUIT/CUIL.',
  },
  {
    id: 'cuit-separado',
    // Con espacios o puntos en el medio: 2 dígitos, 8 (o el DNI con puntos) y 1.
    content: /(?<![\d.,])(20|23|24|27|30|33|34)[ .\u00a0/-](\d{8}|\d{2}\.\d{3}\.\d{3})[ .\u00a0/-]\d(?!\d|[.,]\d)/,
    msg: 'parece un CUIT/CUIL.',
  },
  {
    id: 'dni',
    // Sólo con la palabra al lado: un número suelto con puntos también es un importe.
    content: /\b(d\.?n\.?i|documento)\b[^\w\n]{0,6}(n(ro|um)?[°º.]*\s*)?\d{1,2}\.?\d{3}\.?\d{3}(?!\d)/i,
    msg: 'parece un DNI.',
  },
  {
    id: 'legajo',
    // Instrucción de Willy (2026-08-20): el número de legajo se pasa por chat
    // —es lo que le deja encontrar la fila en su archivo— pero no queda escrito
    // en un documento del repo. En una spec, el caso se nombra por lo que le
    // pasa ("el legajo sin movimiento en el mes"), no por su número.
    // También como lo trae un archivo ("legajo": "…", Legajo: …, Leg. …). Quedan
    // afuera el '007' y el '12-B' con que la documentación explica cómo se comparan.
    content: /(\b(legajos?|leg\.)|legajo(?=["']\s*:))["'`*_]*\s*([:#=]\s*|n(ro|um)?[°º.]*\s*)*["'`*_]*\s*(?!007\b)\d{2,}(?!\d|-[A-Z]\b)/i,
    skip: SKIP_LEGAJO,
    msg: 'es un número de legajo. Por chat sí, en el repo no: nombrá el caso por lo que le pasa ("el legajo con doble quincena").',
  },
  {
    id: 'email',
    content: /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g,
    filter: (m) => !EMAIL_OK.test(m),
    msg: 'es la casilla de correo de una persona. Nombrala por su rol ("la casilla de Guille", "el analista").',
  },
  {
    id: 'ruta-personal',
    // C:\Users\<alguien>\ o /Users/<alguien>/: lleva el nombre de usuario de una persona.
    content: /\b[A-Za-z]:\\Users\\[^\\<>\s]+|\/(Users|home)\/[A-Za-z][\w.-]*\//g,
    filter: (m) => !/<[^>]*>|\/home\/(user|runner)\/|\/Users\/(runner|user)\//i.test(m),
    msg: 'es una carpeta personal (lleva el usuario de alguien). Escribí la ruta desde la carpeta del proyecto.',
  },
];

const PATH_RULES = RULES.filter((r) => r.path);
const NO_SE_LEE = {
  id: 'no-se-pudo-leer',
  msg: 'no se pudo leer, así que no se sabe qué trae. Si es una imagen, guardala como .png; si no, no va al repo.',
};

function git(args, opts = {}) {
  return execFileSync('git', args, { encoding: 'utf8', maxBuffer: Infinity, stdio: ['pipe', 'pipe', 'pipe'], ...opts });
}

/** El mensaje queda en el registro de CI, que es público: se muestra el principio del dato, lo justo para encontrarlo. */
function tapar(texto) {
  if (texto.includes('@')) return `${texto[0]}•••@•••`;
  if (/^([A-Za-z]:\\|\/)/.test(texto)) return texto.replace(/((?:Users|home)[\\/].).*/, '$1•••');
  let vistos = 0;
  return texto.replace(/\d/g, (d) => (++vistos <= 2 ? d : '•'));
}

/** Reglas de contenido sobre un texto. `rotulo` es lo que se muestra como "dónde". */
function revisarTexto(rotulo, text, { esArchivo = null } = {}) {
  const hits = [];
  for (const rule of RULES) {
    if (!rule.content) continue;
    if (esArchivo && rule.skip?.some((re) => re.test(esArchivo))) continue;
    const re = new RegExp(rule.content.source, rule.content.flags.includes('g') ? rule.content.flags : `${rule.content.flags}g`);
    text.split('\n').forEach((linea, i) => {
      for (const m of linea.matchAll(re)) {
        if (rule.filter && !rule.filter(m[0])) continue;
        hits.push({ donde: `${rotulo}:${i + 1}`, rule, sample: tapar(m[0]) });
      }
    });
  }
  return hits;
}

/** El contenido como texto, o null si no es texto. Un "Texto Unicode" de Excel es UTF-16 y sí se lee. */
function comoTexto(buf) {
  if (buf[0] === 0xff && buf[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf);
  if (buf[0] === 0xfe && buf[1] === 0xff) return new TextDecoder('utf-16be').decode(buf);
  return buf.includes(0) ? null : buf.toString('utf8');
}

/**
 * @param {string} file ruta dentro del repo
 * @param {Buffer|null} contenido null si no se pudo leer
 * @param {string} [prefijo] de qué commit es, para el mensaje
 */
function revisarArchivo(file, contenido, prefijo = '') {
  if (ALLOWLIST.has(file)) return [];
  // El nombre también se publica: "Recibo 20-…pdf".
  const nombre = revisarTexto('', file, { esArchivo: file });
  if (nombre.length) return nombre.map((h) => ({ ...h, donde: `${prefijo}${tapar(file)} (el nombre del archivo)` }));
  const cerrado = PATH_RULES.find((r) => r.path.test(file));
  if (cerrado) return [{ donde: prefijo + file, rule: cerrado, sample: null }];
  if (SKIP_CONTENT.some((re) => re.test(file)) || (contenido && BINARY_OK.test(file))) return [];
  const text = contenido && comoTexto(contenido);
  if (text === null) return [{ donde: prefijo + file, rule: NO_SE_LEE, sample: null }];
  return revisarTexto(prefijo + file, text, { esArchivo: file });
}

/** `[{ file, sha }]` de una salida `--raw -z`: los nombres llegan tal cual, con acentos y espacios. */
function leerRaw(salida) {
  const partes = salida.split('\0');
  const files = [];
  for (let i = 0; i + 1 < partes.length; i += 2) files.push({ sha: partes[i].split(' ')[3], file: partes[i + 1] });
  return files;
}

/** El contenido de cada objeto de git, todos en una sola llamada. Un objeto que no está (o no es un archivo) queda en null. */
function leerObjetos(shas) {
  const out = new Map();
  if (!shas.length) return out;
  const buf = git(['cat-file', '--batch'], { input: Buffer.from(`${shas.join('\n')}\n`), encoding: 'buffer' });
  let pos = 0;
  for (const sha of shas) {
    const fin = buf.indexOf(10, pos);
    const [, tipo, largo] = buf.toString('utf8', pos, fin).split(' ');
    pos = fin + 1;
    if (largo === undefined) { out.set(sha, null); continue; } // "<sha> missing"
    out.set(sha, tipo === 'blob' ? buf.subarray(pos, pos + Number(largo)) : null);
    pos += Number(largo) + 1;
  }
  return out;
}

/** Revisa archivos leídos de git. `files`: `[{ file, sha, prefijo? }]`; el mismo contenido en el mismo lugar se mira una vez. */
function revisarDeGit(files) {
  const unicos = [...new Map(files.map((f) => [`${f.sha} ${f.file}`, f])).values()];
  const contenidos = leerObjetos([...new Set(unicos.map((f) => f.sha))]);
  return unicos.flatMap((f) => revisarArchivo(f.file, contenidos.get(f.sha), f.prefijo));
}

const RAW = ['--raw', '-z', '--no-abbrev', '--no-renames', '--ignore-submodules=none', '--diff-filter=ACMT'];

/** Lo que un commit agrega o cambia. En una unión de ramas, sólo lo que no venía igual en ninguna de las dos. */
function archivosDelCommit(sha, padres) {
  if (padres.length < 2) return leerRaw(git(['diff-tree', '-r', '--root', '--no-commit-id', ...RAW, sha]));
  const listas = padres.map((p) => leerRaw(git(['diff-tree', '-r', ...RAW, p, sha])));
  return listas[0].filter((f) => listas.every((l) => l.some((g) => g.file === f.file)));
}

/** Cada commit por separado: sus archivos y su mensaje. `limites` son argumentos de `git rev-list`. */
function revisarCommits(limites) {
  const files = [];
  const hits = [];
  for (const linea of git(['rev-list', '--reverse', '--parents', ...limites]).split('\n').filter(Boolean)) {
    const [sha, ...padres] = linea.split(' ');
    const corto = sha.slice(0, 7);
    files.push(...archivosDelCommit(sha, padres).map((f) => ({ ...f, prefijo: `commit ${corto} · ` })));
    hits.push(...revisarTexto(`mensaje del commit ${corto}`, git(['log', '-1', '--format=%B', sha])));
  }
  return [...revisarDeGit(files), ...hits];
}

function leerDeLaCarpeta(file) {
  try { return readFileSync(file); } catch { return null; }
}

/** Sólo las líneas del mensaje que escribió alguien (git deja comentarios con #). */
const sinComentarios = (txt) => txt.split('\n').map((l) => (l.startsWith('#') ? '' : l)).join('\n');

const args = process.argv.slice(2);
let hits = [];
let que = 'el commit';

try {
  if (args[0] === '--mensaje') {
    hits = revisarTexto('mensaje del commit', sinComentarios(readFileSync(args[1], 'utf8')));
  } else if (args[0] === '--texto') {
    que = args[1] || 'el texto';
    hits = revisarTexto(que, readFileSync(0, 'utf8'));
  } else if (args[0] === '--rango') {
    que = 'la subida';
    hits = revisarCommits([`${args[1]}..${args[2] || 'HEAD'}`]);
  } else if (args[0] === '--nuevos') {
    que = 'la subida';
    // Al subir por dirección, o a un remoto que nunca se bajó, git no sabe qué hay del otro lado:
    // se descuenta lo que ya está en cualquier remoto conocido. Nadie puede corregir lo ya publicado.
    const remoto = args[2] || 'origin';
    const conocido = git(['for-each-ref', '--count=1', `refs/remotes/${remoto}/`]).trim();
    hits = revisarCommits([args[1] || 'HEAD', '--not', conocido ? `--remotes=${remoto}` : '--remotes']);
  } else if (args[0] === '--todo') {
    que = 'la revisión';
    // `ls-tree -z`: "<modo> <tipo> <sha>\t<ruta>"
    hits = revisarDeGit(git(['ls-tree', '-r', '-z', '--full-tree', args[1] || 'HEAD']).split('\0').filter(Boolean).map((l) => {
      const [datos, ...ruta] = l.split('\t');
      return { sha: datos.split(' ')[2], file: ruta.join('\t') };
    }));
  } else if (args.length) {
    hits = args.flatMap((file) => revisarArchivo(file, leerDeLaCarpeta(file)));
  } else {
    hits = revisarDeGit(leerRaw(git(['diff', '--cached', ...RAW])));
  }
} catch (err) {
  console.error(`\nSe frenó ${que}: el chequeo de datos de empleados no pudo terminar, así que no se sabe si está limpio.\n`
    + `  ${String(err.stderr || err.message).trim().split('\n')[0]}\n`);
  process.exit(1);
}

if (!hits.length) process.exit(0);

console.error(`\nSe frenó ${que}: hay datos que parecen de un empleado o de una empresa.\n`);
for (const h of hits) {
  const muestra = h.sample ? ` -> ${h.sample}` : '';
  console.error(`  ${h.donde}${muestra}\n     ${h.rule.msg}`);
}
console.error(`
Qué hacer:
  - Si es un dato real: sacalo. En una captura, regenerá la imagen con datos
    inventados; en un texto, nombrá el caso por lo que le pasa ("el legajo sin
    movimiento en el mes"), no por su número.
  - Si está en un commit ya hecho, borrarlo en otro commit no alcanza: queda en la
    historia. Corregí ese commit (git commit --amend, o un rebase si es más viejo)
    antes de subir.
  - Si es inventado y el chequeo se equivocó: agregá el archivo a ALLOWLIST en
    scripts/check-datos-sensibles.mjs con el motivo.
  - Saltearlo con --no-verify no sirve: el pre-push y CI lo vuelven a chequear.
`);
process.exit(1);
