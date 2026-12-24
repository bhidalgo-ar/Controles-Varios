// solapaResumen.js — Dibuja la solapa Resumen de un control sin navegador, para poder afirmar sobre lo que lee
// el analista (tarjetas y veredicto) y no sólo sobre la cuenta.

/** El HTML de la solapa Resumen que arma `render(results, container)`. */
export function htmlDelResumen(render, results) {
  const nodo = () => ({
    innerHTML: '', textContent: '', hijos: [], dataset: {}, style: {}, classList: { add() {}, toggle() {} },
    appendChild(h) { this.hijos.push(h); return h; }, setAttribute() {}, addEventListener() {},
  });
  const antes = globalThis.document;
  const teniaStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  globalThis.document = { ...antes, createElement: nodo };
  Object.defineProperty(globalThis, 'localStorage',
    { configurable: true, value: { getItem: () => '{"tab":"resumen"}', setItem() {} } });
  const host = nodo();
  try { render(results, host); } finally {
    globalThis.document = antes;
    delete globalThis.localStorage;
    if (teniaStorage) Object.defineProperty(globalThis, 'localStorage', teniaStorage);
  }
  const html = (n) => `${n.innerHTML} ${n.textContent} ${n.hijos.map(html).join(' ')}`;
  return html(host);
}

/** Una tarjeta por su título: `{ tone, texto }`, o null si no está. */
export function tarjeta(html, label) {
  const bloque = html.split('<div class="rb-tile">').slice(1).find(b => b.includes(`rb-tile__label">${label}<`));
  if (!bloque) return null;
  const [, tone = null] = bloque.match(/rb-tile__value--(\w+)/) || [];
  return { tone, texto: bloque.split('rb-tiles')[0].replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim() };
}
