#!/usr/bin/env node
// Freno para que no entre al repo (que es público) un dato de un empleado o de
// una empresa. No adivina: bloquea patrones que sólo aparecen en datos reales.
// Si algo es un falso positivo, se agrega a ALLOWLIST con el motivo.
//
// Dónde corre (cada capa tapa lo que se le escapa a la anterior):
//   · pre-commit   → los archivos que se están por commitear.
//   · commit-msg   → el mensaje del commit.
//   · pre-push     → todos los archivos y mensajes de lo que se sube, aunque
//                    se haya commiteado sin hooks o con --no-verify.
//   · CI           → lo mismo sobre el PR, más el título y la descripción.
// Los hooks de git se activan solos con `npm install` (script "prepare") y, en
// una sesión de Claude Code, con el hook SessionStart de .claude/settings.json.
//
// Modos:
//   node scripts/check-datos-sensibles.mjs                 archivos en stage
//   node scripts/check-datos-sensibles.mjs a.js b.md       esos archivos
//   node scripts/check-datos-sensibles.mjs --mensaje F     el texto del archivo F (mensaje de commit)
//   node scripts/check-datos-sensibles.mjs --texto ROTULO  el texto que llega por stdin
//   node scripts/check-datos-sensibles.mjs --rango BASE HEAD
//                                                          archivos tocados y mensajes de BASE..HEAD

import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync, statSync } from 'node:fs';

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

// Los tests usan datos inventados por política (CLAUDE.md § Privacidad), así que
// un "legajo 1001" ahí es deliberado. La regla de legajo no aplica a esos archivos.
const SKIP_LEGAJO = [/^tests\//, /^scripts\/check-datos-sensibles\.mjs$/];

// Casillas que no son de una persona: la de contacto del estudio, las de
// ejemplo y las "noreply" de las firmas de commit.
const EMAIL_OK = /^(info_ar@bhidalgo\.com\.ar|[^@\s]*noreply[^@\s]*@[^@\s]+|[^@\s]+@example\.(com|org|net))$/i;

const RULES = [
  {
    id: 'planilla-de-cliente',
    // Un export de Meta4/Axton nunca es documentación: es la nómina de alguien.
    path: /\.(xlsx|xlsm|xls|csv|tsv)$/i,
    msg: 'planilla de datos (export de cliente). No va al repo — usá SharePoint.',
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
    id: 'legajo',
    // Instrucción de Willy (2026-08-20): el número de legajo se pasa por chat
    // —es lo que le deja encontrar la fila en su archivo— pero no queda escrito
    // en un documento del repo. En una spec, el caso se nombra por lo que le
    // pasa ("el legajo sin movimiento en el mes"), no por su número.
    content: /\blegajos?\s+(n[°º.]?\s*)?\d{2,}/i,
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

function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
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
        hits.push({ donde: `${rotulo}:${i + 1}`, rule, sample: m[0] });
      }
    });
  }
  return hits;
}

function revisarArchivos(files) {
  const hits = [];
  for (const file of files) {
    if (ALLOWLIST.has(file)) continue;
    const planilla = RULES.find((r) => r.path);
    if (planilla.path.test(file)) { hits.push({ donde: file, rule: planilla, sample: null }); continue; }
    if (!existsSync(file) || statSync(file).isDirectory()) continue;
    if (SKIP_CONTENT.some((re) => re.test(file))) continue;
    let text;
    try {
      text = readFileSync(file, 'utf8');
    } catch {
      continue; // ilegible: las reglas de contenido no aplican
    }
    if (text.includes(String.fromCharCode(0))) continue; // binario (una captura)
    hits.push(...revisarTexto(file, text, { esArchivo: file }));
  }
  return hits;
}

/** Sólo las líneas del mensaje que escribió alguien (git deja comentarios con #). */
const sinComentarios = (txt) => txt.split('\n').map((l) => (l.startsWith('#') ? '' : l)).join('\n');

const args = process.argv.slice(2);
let hits = [];
let que = 'el commit';

if (args[0] === '--mensaje') {
  hits = revisarTexto('mensaje del commit', sinComentarios(readFileSync(args[1], 'utf8')));
} else if (args[0] === '--texto') {
  que = args[1] || 'el texto';
  hits = revisarTexto(que, readFileSync(0, 'utf8'));
} else if (args[0] === '--rango') {
  const [, base, head = 'HEAD'] = args;
  que = 'el push';
  const files = git('diff', '--name-only', '--diff-filter=ACMR', `${base}...${head}`).split('\n').filter(Boolean);
  hits = revisarArchivos(files);
  const shas = git('rev-list', `${base}..${head}`).split('\n').filter(Boolean);
  for (const sha of shas) {
    hits.push(...revisarTexto(`mensaje del commit ${sha.slice(0, 7)}`, git('log', '-1', '--format=%B', sha)));
  }
} else {
  const files = args.length ? args : git('diff', '--cached', '--name-only', '--diff-filter=ACMR').split('\n').filter(Boolean);
  hits = revisarArchivos(files);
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
    movimiento en el mes"), no por su número. Si está en un mensaje de commit ya
    hecho, corregilo (git commit --amend, o un rebase si es más viejo) antes de subir.
  - Si es inventado y el chequeo se equivocó: agregá el archivo a ALLOWLIST en
    scripts/check-datos-sensibles.mjs con el motivo.
  - Saltearlo con --no-verify no sirve: el pre-push y CI lo vuelven a chequear.
`);
process.exit(1);
