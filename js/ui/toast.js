// toast.js — Sistema de notificaciones no bloqueantes
//
// Reemplaza alert() y confirm() nativos por toasts y diálogos con estilo H&A.
//   showToast(message, type, duration)  — notificación sin bloquear la UI
//   showConfirm(message, opts)          — diálogo de confirmación, devuelve Promise<boolean>

import { icon } from './icons.js';

let container = null;

function getContainer() {
  if (!container || !document.body.contains(container)) {
    container = document.createElement('div');
    container.className = 'toast-container';
    document.body.appendChild(container);
  }
  return container;
}

function escHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * @param {string} message
 * @param {'info'|'success'|'warning'|'danger'} type
 * @param {number} [duration]  ms; 0 = hasta que el usuario lo cierre. Un error se queda siempre: los demás se van solos.
 */
export function showToast(message, type = 'info', duration = type === 'danger' ? 0 : 4500) {
  const c    = getContainer();
  const el   = document.createElement('div');
  el.className = `toast toast--${type}`;
  el.setAttribute('role', type === 'danger' ? 'alert' : 'status');
  const icons  = { info: 'ℹ', success: '✓', warning: '⚠', danger: '✕' };

  el.innerHTML = `
    <span style="font-size:1.15em;flex-shrink:0;line-height:1;">${icons[type] || 'ℹ'}</span>
    <span style="flex:1;line-height:1.4;">${escHtml(message)}</span>
    <button type="button" class="toast__cerrar"${type === 'danger' ? '>Cerrar' : ' title="Cerrar" aria-label="Cerrar">✕'}</button>
  `;

  const close = () => {
    el.style.transition = 'opacity 180ms ease, transform 180ms ease';
    el.style.opacity    = '0';
    el.style.transform  = 'translateX(120%)';
    setTimeout(() => el.remove(), 200);
  };

  el.querySelector('button').addEventListener('click', close);
  c.appendChild(el);

  if (duration > 0) setTimeout(close, duration);
  return close;
}

/**
 * Reemplaza confirm() nativo. Devuelve Promise<boolean>.
 * @param {string} message
 * @param {{ confirmLabel?: string, cancelLabel?: string, type?: 'warning'|'danger'|'info',
 *           requireText?: string }} opts  `requireText`: si se pasa, el botón de
 *           confirmar queda deshabilitado hasta que el usuario tipee ese texto
 *           exacto — fricción a propósito para acciones irreversibles (ver
 *           "Borrar definitivamente" en clientsList.js).
 */
export function showConfirm(message, {
  confirmLabel = 'Sí, continuar',
  cancelLabel  = 'Cancelar',
  type         = 'warning',
  requireText  = null,
} = {}) {
  return new Promise(resolve => {
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';

    const icons    = { warning: 'aviso', danger: 'borrar', info: 'info' };
    const btnClass = type === 'danger' ? 'btn--danger' : 'btn--primary';

    overlay.innerHTML = `
      <div class="modal" style="max-width:420px;">
        <div class="modal__body" style="text-align:center;padding:var(--sp-8) var(--sp-6) var(--sp-5);">
          <div style="font-size:2em;margin-bottom:var(--sp-3);">${icon(icons[type] || 'aviso', '1em')}</div>
          <p style="margin:0;font-size:var(--text-base);color:var(--color-text);line-height:1.5;">${escHtml(message)}</p>
          ${requireText ? `
            <input type="text" class="form-input" id="js-confirm-typed" autocomplete="off"
                   placeholder="${escHtml(requireText)}"
                   style="margin-top:var(--sp-4);text-align:center;">
          ` : ''}
        </div>
        <div class="modal__footer" style="justify-content:center;gap:var(--sp-3);">
          <button class="btn btn--ghost" id="js-confirm-cancel">${escHtml(cancelLabel)}</button>
          <button class="btn ${btnClass}" id="js-confirm-ok" ${requireText ? 'disabled' : ''}>${escHtml(confirmLabel)}</button>
        </div>
      </div>
    `;

    const cleanup = (result) => { overlay.remove(); resolve(result); };

    const okBtn = overlay.querySelector('#js-confirm-ok');
    okBtn.addEventListener('click',                                     () => cleanup(true));
    overlay.querySelector('#js-confirm-cancel').addEventListener('click', () => cleanup(false));
    overlay.addEventListener('click', e => { if (e.target === overlay) cleanup(false); });
    // Esc cancela
    const onKey = (e) => { if (e.key === 'Escape') { document.removeEventListener('keydown', onKey); cleanup(false); } };
    document.addEventListener('keydown', onKey);

    document.body.appendChild(overlay);

    if (requireText) {
      const input = overlay.querySelector('#js-confirm-typed');
      input.addEventListener('input', () => { okBtn.disabled = input.value.trim() !== requireText; });
      input.focus();
    } else {
      okBtn.focus();
    }
  });
}
