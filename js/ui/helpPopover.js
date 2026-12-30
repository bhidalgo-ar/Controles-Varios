// helpPopover.js — Botón "?" con popover de ayuda, reutilizable y accesible.
//
// Se usa para la ayuda "cómo ejecutar un control" que aparece junto al título
// en el home, el wizard de ejecución y la pantalla de resultados (la misma
// explicación en las 3). El equipo es experto, así que la ayuda no estorba:
// vive detrás de un "?": se abre al pasar el mouse por encima, y con un clic queda abierta.
//
// Accesibilidad: el botón es role de disparo con aria-haspopup="dialog" +
// aria-expanded/aria-controls sincronizados; el panel es role="dialog" con
// aria-label. Escape cierra y devuelve el foco al botón; click afuera cierra;
// sólo un popover abierto a la vez.

let idCounter = 0;
/** Cuánto espera para cerrarse al salir con el mouse: alcanza para llegar del "?" al panel. */
const DEMORA_AL_SALIR = 200;

// Popovers abiertos (normalmente 0 o 1). Un solo set de listeners a nivel de
// módulo — no uno por instancia (si no, cada re-render dejaría listeners
// colgados apuntando a paneles ya desmontados).
const openPopovers = new Set();

export function closeAllPopovers() {
  for (const inst of [...openPopovers]) inst.close();
}

document.addEventListener('click', closeAllPopovers);
// El panel queda fijo en la ventana: si la página se mueve, ya no está al lado de su «?».
document.addEventListener('scroll', (e) => { if (openPopovers.size && !e.target.closest?.('.help-popover__panel')) closeAllPopovers(); }, { capture: true, passive: true });
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || openPopovers.size === 0) return;
  const last = [...openPopovers].pop();
  closeAllPopovers();
  last?.focusButton();
});

// Contenido estándar: cómo ejecutar un control (el flujo de 3 pasos + la regla
// del semáforo, que es la lógica central del rediseño).
export const CONTROL_HELP = {
  label: 'Cómo ejecutar un control',
  bodyHtml: `
    <ol class="help-popover__steps">
      <li><strong>Elegí los controles</strong> que querés correr para este cliente.</li>
      <li><strong>Cargá cada archivo</strong> en su casillero. Si el nombre no trae la palabra del reporte, la app te avisa.</li>
      <li><strong>Ejecutá</strong> y, cuando termine, tocá «Ver resultados»: ahí está el semáforo de cada control.</li>
    </ol>
    <p class="help-popover__note">
      Semáforo por % con diferencia (de legajos, centros de costo o lo que cuente cada control):
      <b style="color:var(--ok-tx);">verde</b> 0% ·
      <b style="color:var(--warn-tx);">amarillo</b> ≤2% ·
      <b style="color:var(--error-tx);">rojo</b> &gt;2%.
      El color no cuenta todo: un control en verde puede tener casos «Sin comparar».
    </p>
    <button type="button" class="guide-link" data-guide="">▶ Ver la guía de cada control</button>
  `,
};

/** El panel va abajo del «?»; si no entra, arriba. Y nunca se sale por los costados. */
function acomodar(btn, panel) {
  const b = btn.getBoundingClientRect(), { offsetWidth: ancho, offsetHeight: alto } = panel;
  const aire = 6, borde = 8, { clientWidth, clientHeight } = document.documentElement;
  const abajo = b.bottom + aire + alto <= clientHeight - borde || b.top - aire - alto < borde;
  panel.style.top = `${abajo ? b.bottom + aire : b.top - aire - alto}px`;
  panel.style.left = `${Math.max(borde, Math.min(b.left, clientWidth - borde - ancho))}px`;
}

/**
 * Monta un botón "?" con popover de ayuda dentro de `container`.
 *
 * @param {HTMLElement} container - se reemplaza su innerHTML
 * @param {object} opts
 * @param {string} opts.label     - título del panel (y aria-label del botón)
 * @param {string} opts.bodyHtml  - HTML del cuerpo del panel
 * @returns {{ close: () => void }}
 */
export function renderHelpPopover(container, { label, bodyHtml } = {}) {
  const id = `help-pop-${++idCounter}`;

  container.innerHTML = `
    <span class="help-popover">
      <button type="button" class="help-popover__btn" id="${id}-btn"
        aria-haspopup="dialog" aria-expanded="false" aria-controls="${id}-panel"
        aria-label="${esc(label || 'Ayuda')}">?</button>
      <div class="help-popover__panel" id="${id}-panel" role="dialog"
        aria-label="${esc(label || 'Ayuda')}" hidden>
        ${label ? `<h4 class="help-popover__title">${esc(label)}</h4>` : ''}
        <div class="help-popover__body">${bodyHtml || ''}</div>
      </div>
    </span>
  `;

  const caja  = container.querySelector('.help-popover');
  const btn   = container.querySelector(`#${id}-btn`);
  const panel = container.querySelector(`#${id}-panel`);

  // Abierto por el mouse se cierra al salir; con un clic queda fijo hasta otro clic, Escape o un clic afuera.
  let fijo = false, salida = null;
  const inst = {
    close() {
      fijo = false;
      clearTimeout(salida);
      panel.setAttribute('hidden', '');
      btn.setAttribute('aria-expanded', 'false');
      openPopovers.delete(inst);
    },
    open() {
      closeAllPopovers(); // sólo un popover abierto a la vez
      panel.removeAttribute('hidden');
      acomodar(btn, panel);
      btn.setAttribute('aria-expanded', 'true');
      openPopovers.add(inst);
    },
    focusButton() { btn.focus(); },
  };

  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (fijo) return inst.close();
    if (panel.hasAttribute('hidden')) inst.open();
    fijo = true;
  });
  caja.addEventListener('pointerenter', (e) => {
    clearTimeout(salida);
    if (e.pointerType === 'mouse' && panel.hasAttribute('hidden')) inst.open();
  });
  caja.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'mouse' && !fijo) salida = setTimeout(() => inst.close(), DEMORA_AL_SALIR);
  });
  // Clicks dentro del panel no lo cierran (sí el click-afuera global).
  panel.addEventListener('click', (e) => e.stopPropagation());

  return inst;
}

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
