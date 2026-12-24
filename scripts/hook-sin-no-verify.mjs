#!/usr/bin/env node
// Hook PreToolUse de Claude Code (Bash): no deja que una sesión se saltee el
// chequeo de datos sensibles. Frena `git commit`/`git push` con --no-verify
// (o `commit -n`) y que se cambie la carpeta de los hooks, de una vez
// (`git config core.hooksPath`) o sólo para un comando (`git -c core.hooksPath=…`,
// o las variables GIT_CONFIG_*). Exit 2 = la herramienta no corre y Claude lee el motivo.

import { readFileSync } from 'node:fs';

let cmd = '';
try {
  cmd = JSON.parse(readFileSync(0, 'utf8'))?.tool_input?.command || '';
} catch {
  process.exit(0); // sin entrada legible no hay nada que frenar
}

// Lo que va entre comillas y es el mensaje de un commit, o una frase, no son
// opciones: se saca antes de mirar. Una opción entre comillas ("core.hooksPath=x")
// cuenta igual que sin comillas.
const unaLinea = cmd.replace(/\\\n/g, ' ');
const sinFrases = unaLinea.replace(/"((?:[^"\\]|\\.)*)"|'([^']*)'/g, (todo, a, b, pos) => {
  const texto = a ?? b;
  const esMensaje = /(^|\s)(-[a-zA-Z]*m|--message)[ =]?$/.test(unaLinea.slice(0, pos));
  return esMensaje || (/\s/.test(texto) && !/^core\.hooksPath/i.test(texto)) ? '""' : texto;
});
// Cada comando de una cadena (a && b; c | d) por separado.
const partes = sinFrases.split(/&&|\|\||[;|\n]/);
const motivo = (() => {
  for (const p of partes) {
    // git no distingue mayúsculas en el nombre de una configuración.
    if (/\bgit\b|\bGIT_CONFIG/.test(p) && /core\.hooksPath/i.test(p) && !/core\.hooksPath[\s=]+\.githooks(\s|$)/i.test(p)) return 'cambia core.hooksPath';
    if (!/\bgit\b/.test(p)) continue;
    // `--no-ver` alcanza: git completa las opciones abreviadas. `--no-verify-signatures` es otra cosa.
    if (/\b(commit|push|merge|rebase|am)\b/.test(p) && /--no-v(e(r(i(fy?)?)?)?)?(?![\w-])/.test(p)) return 'usa --no-verify';
    if (/\bcommit\b/.test(p) && /(^|\s)-(?!u)[a-zA-Z]*n[a-zA-Z]*(\s|$)/.test(p.split(/\bcommit\b/)[1] || '')) return 'usa commit -n (= --no-verify)';
  }
  return null;
})();

if (!motivo) process.exit(0);
console.error(`Frenado: el comando ${motivo}, y eso saltea el chequeo de datos de empleados y empresas `
  + '(scripts/check-datos-sensibles.mjs). Si el chequeo frenó algo, sacá el dato; si es un falso positivo, '
  + 'sumá el archivo a ALLOWLIST con el motivo.');
process.exit(2);
