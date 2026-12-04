#!/usr/bin/env node
// Hook PreToolUse de Claude Code (Bash): no deja que una sesión se saltee el
// chequeo de datos sensibles. Frena `git commit`/`git push` con --no-verify
// (o `commit -n`) y que se cambie a dónde apunta core.hooksPath. Exit 2 = la
// herramienta no corre y Claude lee el motivo.

import { readFileSync } from 'node:fs';

let cmd = '';
try {
  cmd = JSON.parse(readFileSync(0, 'utf8'))?.tool_input?.command || '';
} catch {
  process.exit(0); // sin entrada legible no hay nada que frenar
}

// Cada comando de una cadena (a && b; c | d) por separado.
// Lo que va entre comillas (el mensaje de un commit) no son opciones: se saca
// antes de mirar.
const sinComillas = cmd.replace(/"(?:[^"\\]|\\.)*"|'[^']*'/g, '""');
const partes = sinComillas.split(/&&|\|\||;|\|/);
const motivo = (() => {
  for (const p of partes) {
    if (!/\bgit\b/.test(p)) continue;
    if (/\b(commit|push)\b/.test(p) && /--no-verify\b/.test(p)) return 'usa --no-verify';
    if (/\bcommit\b/.test(p) && /(^|\s)-[a-zA-Z]*n[a-zA-Z]*(\s|$)/.test(p.split(/\bcommit\b/)[1] || '')) return 'usa commit -n (= --no-verify)';
    if (/\bconfig\b/.test(p) && /core\.hooksPath/.test(p) && !/core\.hooksPath\s+\.githooks\b/.test(p)) return 'cambia core.hooksPath';
  }
  return null;
})();

if (!motivo) process.exit(0);
console.error(`Frenado: el comando ${motivo}, y eso saltea el chequeo de datos de empleados y empresas `
  + '(scripts/check-datos-sensibles.mjs). Si el chequeo frenó algo, sacá el dato; si es un falso positivo, '
  + 'sumá el archivo a ALLOWLIST con el motivo.');
process.exit(2);
