// icons.js — Los íconos de línea de la app, en un solo lugar.
//
// Reemplazan a los emojis, que cada sistema dibuja distinto (en Windows salen a
// color y con otro tamaño) y en tema oscuro no toman el color del texto.
//
// Los controles siguen escribiendo sus ítems de exportar con el emoji adelante
// ('📊 Exportar a Excel (.xlsx)'): `labelConIcono()` lo cambia por el ícono al
// dibujar, así ningún módulo tiene que saber de íconos.

const PATHS = {
  tabla:    '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 15h18M10 4v16"/>',
  hoja:     '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>',
  copiar:   '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15a1 1 0 0 1-1-1V6a2 2 0 0 1 2-2h8a1 1 0 0 1 1 1"/>',
  imprimir: '<path d="M7 8V3h10v5M7 17H5a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M7 14h10v7H7z"/>',
  bajar:    '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
  subir:    '<path d="M12 16V5M7 9l5-5 5 5M5 20h14"/>',
  candado:  '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  abierto:  '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.6-1.7"/>',
  llave:    '<circle cx="8" cy="15" r="4"/><path d="M11 12l8-8M16 7l3 3"/>',
  borrar:   '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>',
  carpeta:  '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  paquete:  '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/>',
  borrador: '<path d="M4 20l1-4L16 5l3 3L8 19z"/><path d="M14 7l3 3"/>',
  revisado: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l3 3 5-6"/>',
  aviso:    '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17v.5"/>',
  info:     '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.5"/>',
  rayo:     '<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>',
  guardar:  '<path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h7V4M8 20v-6h8v6"/>',
  ocultar:  '<path d="M4 4l16 16M9.5 5.6A9.7 9.7 0 0 1 12 5c5 0 8.5 4.5 9.5 7a14 14 0 0 1-2.7 3.9M6.2 7.2A14 14 0 0 0 2.5 12c1 2.5 4.5 7 9.5 7 1.6 0 3-.4 4.3-1.1M10 10a3 3 0 0 0 4 4"/>',
  vacio:    '<path d="M4 13l3-8h10l3 8v6H4z"/><path d="M4 13h5l1 2h4l1-2h5"/>',
  auto:     '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16v4M17 18h4"/>',
};

/** Un ícono de línea del tamaño del texto que acompaña. Es decorativo: el texto dice qué es. */
export function icon(name, size = '1.15em') {
  const paths = PATHS[name];
  if (!paths) throw new Error(`icons.js: no existe el ícono "${name}"`);
  return `<svg class="ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor"`
    + ` stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths}</svg>`;
}

const POR_EMOJI = {
  '📊': 'tabla', '📄': 'hoja', '📋': 'copiar', '🖨': 'imprimir', '⬇': 'bajar', '⬆': 'subir', '📥': 'subir',
  '🔒': 'candado', '🔓': 'abierto', '🔑': 'llave', '🗑': 'borrar', '📂': 'carpeta', '📦': 'paquete',
  '📝': 'borrador', '📌': 'revisado', '✅': 'revisado', '⚠': 'aviso', '⚡': 'rayo', '💾': 'guardar',
  '🙈': 'ocultar', '📭': 'vacio', '🤖': 'auto',
};

const EMOJI_ADELANTE = new RegExp(`^(${Object.keys(POR_EMOJI).join('|')})\\uFE0F?\\s*`, 'u');

/** '📊 Exportar a Excel' → el ícono + el texto escapado. Sin emoji adelante, sólo el texto. */
export function labelConIcono(text) {
  const s = String(text ?? '');
  const m = s.match(EMOJI_ADELANTE);
  return m ? `${icon(POR_EMOJI[m[1]])} ${esc(s.slice(m[0].length))}` : esc(s);
}

function esc(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
