// Ningún botón ni campo sale con el dibujo del navegador: alguna de sus clases tiene que existir en css/.
// El 30/12/2026 se borró una regla de results.css que usaban siete pantallas y «Todos» y «Ninguno» salieron sin estilo.
import { readdirSync, readFileSync } from 'node:fs';

const leer = (dir, ext) => readdirSync(dir, { recursive: true }).filter(f => f.endsWith(ext)).map(f => [`${dir}/${f}`, readFileSync(`${dir}/${f}`, 'utf8')]);
const conRegla = new Set(leer('css', '.css').flatMap(([, t]) => [...t.matchAll(/\.([a-zA-Z][\w-]+)/g)].map(m => m[1])));
// Un campo de la configuración de GTN GSMA, anterior a este test.
const CONOCIDOS = ['js/ui/gtnGsmaConfigEditor.js input'];

let mirados = 0;
const sinEstilo = [];
for (const [archivo, texto] of leer('js', '.js')) {
  for (const [, , clases] of texto.matchAll(/<(button|input|select)\b[^>]*?class="([^"]*)"/g)) {
    const suyas = clases.replace(/\$\{[^}]*\}/g, ' ').split(/\s+/).filter(c => c && !c.startsWith('js-'));
    if (!suyas.length) continue;
    mirados++;
    if (!suyas.some(c => conRegla.has(c)) && !CONOCIDOS.includes(`${archivo} ${suyas.join(' ')}`)) sinEstilo.push(`${archivo}: ${suyas.join(' ')}`);
  }
}
if (mirados < 50) throw new Error(`Sólo se encontraron ${mirados} botones y campos: el test dejó de leer las pantallas.`);
if (sinEstilo.length) throw new Error(`Botones o campos sin ninguna regla en css/:\n${sinEstilo.join('\n')}`);
console.log(`✓ ${mirados} botones y campos tienen estilo`);
