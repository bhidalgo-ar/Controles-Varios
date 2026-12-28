// badgeContrast.test.js — Las etiquetas de estado se leen (paso 7 del plan de uso del paquete Meta4).
//
// Mide el contraste de cada par texto/fondo de las etiquetas (`.badge--*` en css/components.css y las marcas de
// los grupos de la pantalla del paquete), en modo claro y en oscuro, leyendo los valores reales de css/tokens.css.
// El mínimo es 4,5 (WCAG AA para texto normal). Antes las etiquetas usaban el color pleno sobre su fondo claro y
// daban entre 2,4 y 3,7. Los fondos con transparencia se aplanan sobre el fondo de la página y sobre el de las
// tarjetas: tiene que pasar en los dos.
//
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/badgeContrast.test.js

import fs from 'node:fs';

const tokens = fs.readFileSync('css/tokens.css', 'utf8');
const components = fs.readFileSync('css/components.css', 'utf8');
const vista = fs.readFileSync('js/ui/meta4PaqueteView.js', 'utf8');

let ok = 0, fail = 0;
function assert(desc, val, extra) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc, extra !== undefined ? JSON.stringify(extra) : ''); fail++; }
}

/** Las variables de un bloque `selector { ... }` de tokens.css. */
function variables(bloque) {
  const out = {};
  for (const m of bloque.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out[m[1]] = m[2].trim().replace(/\s*\/\*.*$/, '');
  return out;
}
function bloqueDesde(inicio) {
  const i = tokens.indexOf(inicio);
  if (i < 0) throw new Error(`no encontré ${inicio} en tokens.css`);
  const abre = tokens.indexOf('{', i);
  let nivel = 0;
  for (let j = abre; j < tokens.length; j++) {
    if (tokens[j] === '{') nivel++;
    if (tokens[j] === '}' && --nivel === 0) return tokens.slice(abre + 1, j);
  }
  throw new Error('bloque sin cerrar');
}

const claro = variables(bloqueDesde(':root {'));
const oscuro = { ...claro, ...variables(bloqueDesde('[data-theme="dark"],')) };

function resolver(valor, vars, hondo = 0) {
  const m = String(valor).match(/^var\((--[\w-]+)\)$/);
  if (!m) return String(valor).trim();
  if (hondo > 8 || !(m[1] in vars)) throw new Error(`no resuelve ${valor}`);
  return resolver(vars[m[1]], vars, hondo + 1);
}
function aRGBA(css) {
  const c = css.trim();
  let m = c.match(/^#([0-9a-f]{6})$/i);
  if (m) return [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)).concat(1);
  m = c.match(/^#([0-9a-f]{3})$/i);
  if (m) return [...m[1]].map(h => parseInt(h + h, 16)).concat(1);
  m = c.match(/^rgba?\(([^)]+)\)$/);
  if (m) { const n = m[1].split(',').map(Number); return [n[0], n[1], n[2], n[3] ?? 1]; }
  throw new Error(`color que no entiendo: ${css}`);
}
const aplanar = (fg, bg) => [0, 1, 2].map(i => fg[i] * fg[3] + bg[i] * (1 - fg[3])).concat(1);
function luminancia([r, g, b]) {
  const [R, G, B] = [r, g, b].map(v => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * R + 0.7152 * G + 0.0722 * B;
}
function contraste(a, b) {
  const [x, y] = [luminancia(a), luminancia(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

// Los pares a medir: cada `.badge--X { background: var(--a); color: var(--b); }` y la marca de cada grupo de la vista.
const pares = [];
for (const m of components.matchAll(/\.badge--(\w+)\s*\{\s*background:\s*([^;]+);\s*color:\s*([^;]+);\s*\}/g)) {
  pares.push({ nombre: `etiqueta ${m[1]}`, bg: m[2].trim(), fg: m[3].trim() });
}
// La marca de cada grupo de la pantalla del paquete: `.paq-marca` (neutra) y `.paq-grupo--<tono> .paq-marca`.
const tonos = [...vista.matchAll(/titulo: '([^']+)'[^}]*?marca: '([^']+)', tono: '(\w+)'/g)].map(m => ({ titulo: m[1], marca: m[2], tono: m[3] }));
for (const t of tonos) {
  const sel = t.tono === 'neutral' ? '\\n\\.paq-marca' : `\\.paq-grupo--${t.tono} \\.paq-marca`;
  const m = components.match(new RegExp(`${sel} \\{[^}]*?background: ([^;]+); color: ([^;]+);`));
  if (m) pares.push({ nombre: `marca «${t.titulo}»`, bg: m[1], fg: m[2] });
}

assert('encontré las 5 etiquetas y las marcas de los grupos de la pantalla del paquete, los de Meta4 y los propios de Axton', pares.length === 11, pares.map(p => p.nombre));

for (const [tema, vars] of [['claro', claro], ['oscuro', oscuro]]) {
  for (const sup of ['--color-bg', '--color-surface']) {
    const base = aRGBA(resolver(`var(${sup})`, vars));
    for (const p of pares) {
      const fondo = aplanar(aRGBA(resolver(p.bg, vars)), base);
      const texto = aplanar(aRGBA(resolver(p.fg, vars)), fondo);
      const r = contraste(texto, fondo);
      assert(`${p.nombre}, modo ${tema}, sobre ${sup}: contraste ${r.toFixed(2)} (mínimo 4,5)`, r >= 4.5, { p, r });
    }
  }
}

// El tamaño, y que el estado no dependa sólo del color.
const tamano = (sel) => Number((components.match(new RegExp(`${sel}\\s*\\{[^}]*font-size:\\s*(\\d+(?:\\.\\d+)?)px`))?.[1]) ?? 0);
assert('la etiqueta mide más de 11 px', tamano('\\.badge') >= 12, tamano('\\.badge'));
assert('cada grupo de la pantalla del paquete lleva un símbolo y su nombre', tonos.length === 6 && tonos.every(t => t.marca && t.titulo) && /paq-marca" aria-hidden="true">\$\{g\.marca\}/.test(vista));

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail > 0) process.exit(1);
