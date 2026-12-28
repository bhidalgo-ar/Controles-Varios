// adminView.js — Modo admin (T6 de PLAN_v2.md)
//
// Pantalla #/admin, protegida por una contraseña cuyo hash SHA-256 se
// compara del lado del cliente. Esto es una barrera de acceso accidental,
// NO seguridad real — el código fuente es público (ver DECISIONS.md D-005).
// La protección real de integridad del seed compartido es el permiso de
// escritura sobre la carpeta de SharePoint donde se publica, no esta
// contraseña.
//
// Desde acá se edita lo mismo que trae el seed (atributos de cliente y
// controlConfigs) y se exporta un archivo con el mismo shape que
// importSeed.js sabe leer — no un formato paralelo.

import {
  getClients, getClient, updateClient, getControlConfigsForClient, getFileProfiles, saveControlConfig,
  getConfig, setConfig, ADMIN_PASSWORD_CONFIG_KEY,
} from '../db.js';
import { resolveClientTolerance, normalizeTolerance } from '../controls/tolerance.js';
import {
  LEGAJO_KEY_MODES, LEGAJO_KEY_MODE_LABELS, DEFAULT_LEGAJO_KEY_MODE, isValidLegajoKeyMode,
} from '../utils/legajo.js';
import { buildClientCatalogs, nombreConfig, NOMBRE_CAMPO_CLIENTE } from './clientsList.js';
import { montarEfectoDelMonto } from './efectoDelMonto.js';
import { FILE_TYPES } from './fileTypes.js';
import { buildSeedExport, textosLibres } from '../seed/exportSeed.js';
import { cambiosSinPublicar, estadoDelCliente } from '../seed/cartera.js';
import { leerBase, tryAutoLoadSeed, revisarSeedPublicado } from '../seed/importSeed.js';
import { downloadBlob } from '../utils/exportData.js';
import { showToast, showConfirm } from './toast.js';
import { RESPONDO, VISTAS, normalizarForma } from '../controls/formaDeVer.js';
import { CONTROL_REGISTRY } from '../controls/registry.js';
import { PARAM_DEFS } from '../controls/meta4Parametros.js';
import { scopeLabel, controlAppliesToClient } from '../controls/scope.js';
import { setHeader } from './appHeader.js';
import { icon } from './icons.js';
import { mensajeError } from '../utils/mensajeError.js';

// La contraseña de admin **la elige Willy desde esta misma pantalla** y su hash
// SHA-256 queda en IndexedDB (`appConfig.adminPasswordHash`), no en este archivo
// (D-013). Antes estaba escrita acá: un hash a la vista en un repo público, y
// encima elegido por un agente y no por él.
//
// La de abajo es la **contraseña de arranque**, la que ya estaba en el código.
// Sigue funcionando mientras no haya una propia guardada, para no dejar afuera de
// #/admin a ningún navegador del equipo que ya la venía usando — y mientras se
// use, la pantalla avisa en pantalla que hay que cambiarla. En cuanto se guarda
// una propia, esta deja de servir.
const BOOTSTRAP_PASSWORD_HASH = '84c88b598db066db85f30cc6b48a64fdf731e6adac8654e567df125a3c170ccc';
const MIN_PASSWORD_LENGTH = 12;
const UNLOCK_SESSION_KEY = 'admin-unlocked';

const CONTROL_CONFIG_STATUSES = [
  { value: 'activo',              label: 'Activo' },
  { value: 'no_aplica',           label: 'No aplica' },
  { value: 'sin_configurar',      label: 'Sin configurar' },
  { value: 'forzado_activo',      label: 'Forzado activo (override)' },
  { value: 'forzado_no_aplica',   label: 'Forzado no aplica (override)' },
];

// El navegador sólo calcula la contraseña en una página con https o abierta desde
// la propia máquina. Sin eso no hay forma de entrar, y la pantalla lo dice.
const puedeCalcularContrasena = () => !!globalThis.crypto?.subtle;
const SIN_HTTPS = 'El navegador no puede revisar la contraseña porque esta página no está abierta con https. '
  + 'Entrá con la dirección que empieza con https://, o abrí la app desde tu propia máquina (localhost).';

async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Hash vigente: el propio si ya se definió uno, el de arranque si no.
 * `usandoArranque` es lo que dispara el aviso en pantalla — no se puede saber
 * mirando el hash a secas.
 */
async function currentPasswordHash() {
  const saved = await getConfig(ADMIN_PASSWORD_CONFIG_KEY);
  return {
    hash: saved || BOOTSTRAP_PASSWORD_HASH,
    usandoArranque: !saved,
  };
}

/** Saca la contraseña propia de este navegador. Devuelve si se hizo. */
async function volverALaDeArranque() {
  const ok = await showConfirm(
    'Se borra la contraseña guardada en este navegador y vuelve a servir la de arranque, la que ya conoce el equipo. '
    + 'No se pierde ningún dato. La contraseña es una traba para no entrar acá sin querer, no una medida de seguridad: '
    + 'por eso cualquiera que use este navegador puede hacer esto. ¿Volver a la de arranque?',
    { confirmLabel: 'Volver a la de arranque' }
  );
  if (!ok) return false;
  try {
    await setConfig(ADMIN_PASSWORD_CONFIG_KEY, null);
  } catch (err) {
    showToast(`No se pudo borrar la contraseña guardada. ${mensajeError(err)}`, 'danger');
    return false;
  }
  showToast('Listo: en este navegador vuelve a servir la contraseña de arranque.', 'success');
  return true;
}

export async function renderAdminView(root) {
  // Con el footer institucional dado de baja, esta pantalla se abre escribiendo
  // la URL — el "← Inicio" de la barra es la única salida que le queda.
  setHeader({
    back:    { label: '← Inicio', href: '#/' },
    context: { name: 'Modo admin' },
  });

  const unlocked = sessionStorage.getItem(UNLOCK_SESSION_KEY) === '1';
  if (!unlocked) {
    await renderPasswordGate(root);
    return;
  }
  await renderAdminPanel(root);
}

async function renderPasswordGate(root) {
  const { usandoArranque } = await currentPasswordHash();
  const sinHttps = !puedeCalcularContrasena();
  root.innerHTML = `
    <div class="page-content" style="max-width:420px;margin:0 auto;">
      <div class="card" style="padding:var(--sp-5);">
        <h2 style="margin-top:0;">Modo admin</h2>
        <p class="text-sm text-muted">
          Esta contraseña es una barrera de acceso accidental, no una protección real
          (el código de esta app es público). Sirve para no entrar acá sin querer.
        </p>
        ${usandoArranque ? `
          <p class="text-sm" style="color:var(--color-warning);">
            ${icon('aviso')} Estás usando la contraseña de arranque, que está a la vista en el repo.
            Cuando entres, cambiala desde «Cambiar contraseña».
          </p>` : ''}
        ${sinHttps ? `<div class="alert alert--warning" role="alert" style="margin-bottom:var(--sp-4);"><div>${esc(SIN_HTTPS)}</div></div>` : ''}
        <form id="js-admin-password-form">
          <div class="form-group">
            <label class="form-label">Contraseña</label>
            <input type="password" class="form-input" id="js-admin-password" autofocus autocomplete="off">
          </div>
          <button type="submit" class="btn btn--primary" style="width:100%;" ${sinHttps ? 'disabled' : ''}>Entrar al modo admin</button>
        </form>
        ${usandoArranque ? '' : `
          <p class="text-sm" style="margin:var(--sp-4) 0 0;">¿No te acordás la contraseña?
            <button type="button" class="btn btn--ghost btn--sm" id="js-admin-password-reset">Volver a la contraseña de arranque</button>
          </p>`}
        <p style="margin-top:var(--sp-4);"><a href="#/">← Volver al inicio</a></p>
      </div>
    </div>
  `;

  const form = root.querySelector('#js-admin-password-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!puedeCalcularContrasena()) return;
    const input = root.querySelector('#js-admin-password');
    const hash = await sha256Hex(input.value);
    const { hash: esperado } = await currentPasswordHash();
    if (hash !== esperado) {
      showToast('Contraseña incorrecta.', 'danger');
      return;
    }
    sessionStorage.setItem(UNLOCK_SESSION_KEY, '1');
    await renderAdminPanel(root);
  });

  root.querySelector('#js-admin-password-reset')?.addEventListener('click', async () => {
    if (await volverALaDeArranque()) await renderPasswordGate(root);
  });
}

async function renderAdminPanel(root) {
  const clients = await getClients();
  const state = { selectedClientId: null };

  root.innerHTML = `
    <div class="page-content">
      <div class="page-actions">
        <div class="page-actions__title">
          <h2>Modo admin</h2>
        </div>
        <div class="page-actions__buttons">
          <button class="btn btn--ghost btn--pill" id="js-admin-password-btn">${icon('llave')} Cambiar contraseña</button>
          <button class="btn btn--ghost btn--pill" id="js-admin-lock-btn">${icon('candado')} Salir del modo admin</button>
        </div>
      </div>

      <div id="js-admin-password-panel"></div>

      <div id="js-admin-cambios"></div>
      ${clients.length === 0
        ? '<div class="empty-state"><p>Acá vas a ver qué le falta configurar a cada cliente. Todavía no hay ninguno: se crean o se importan desde el inicio.</p><a class="btn btn--primary" href="#/">Ir a crear un cliente</a></div>'
        : '<div class="card cartera" id="js-admin-cartera"></div><div id="js-admin-client-detail"></div>'}

      <p style="margin-top:var(--sp-4);"><a href="#/">← Volver al inicio</a></p>
    </div>
  `;

  // Se muestra recién con todo adentro: los paneles de arriba correrían la cartera al llenarse.
  const pagina = root.querySelector('.page-content');
  pagina.style.visibility = 'hidden';

  root.querySelector('#js-admin-lock-btn').addEventListener('click', () => {
    sessionStorage.removeItem(UNLOCK_SESSION_KEY);
    window.location.hash = '#/';
  });

  root.querySelector('#js-admin-password-btn').addEventListener('click', () => {
    renderPasswordChangePanel(root);
  });

  const { usandoArranque } = await currentPasswordHash();
  if (usandoArranque) await renderPasswordChangePanel(root, { aviso: true });

  root.querySelector('#js-admin-cartera')?.addEventListener('click', async (e) => {
    const fila = e.target.closest('[data-client-id]');
    if (!fila) return;
    state.selectedClientId = Number(fila.dataset.clientId);
    marcarElegido(root, state);
    await renderClientDetail(root, state);
    root.querySelector('#js-admin-client-detail').scrollIntoView({ block: 'start', behavior: 'smooth' });
  });
  try { await refrescarResumen(root, state); } finally { pagina.style.visibility = ''; }
}

/** Lo que cambia cuando se guarda algo: la tabla de la cartera y lo que falta publicar. */
async function refrescarResumen(root, state) {
  await Promise.all([renderCartera(root, state), renderCambios(root)]);
}

const marcarElegido = (root, state) => root.querySelectorAll('#js-admin-cartera tr[data-client-id]').forEach(tr => {
  tr.classList.toggle('cartera__fila--elegida', Number(tr.dataset.clientId) === state.selectedClientId);
});

const SISTEMA = { meta4: 'Meta4', axton: 'Axton' };

async function renderCartera(root, state) {
  const host = root.querySelector('#js-admin-cartera');
  if (!host) return;
  const filas = await Promise.all((await getClients()).map(async c => {
    const [configs, perfiles] = await Promise.all([getControlConfigsForClient(c.code), getFileProfiles(c.code)]);
    return { c, e: estadoDelCliente(c, { configs, perfiles }) };
  }));
  const cuenta = (listos, total) => (total
    ? `<span class="status-dot status-dot--sm status-dot--${listos === total ? 'ok' : 'warn'}"></span> ${listos} de ${total}`
    : '<span class="text-muted">No usa</span>');
  host.innerHTML = `
    <div class="cartera__scroll"><table>
      <thead><tr><th>Cliente</th><th>Sistema</th><th class="cartera__num">Controles</th><th>Configuración propia</th><th>Columnas confirmadas</th><th>Para mirar</th></tr></thead>
      <tbody>${filas.map(({ c, e }) => {
        const falta = [e.datos.length && `Cargar ${listar(e.datos)}.`,
          e.paneles.deFabrica.length && `Con valores de fábrica: ${listar(e.paneles.deFabrica.map(nombreDelPanel))}.`,
          e.archivos.faltan.length && `Sin confirmar columnas: ${listar(e.archivos.faltan.map(t => FILE_TYPES[t]?.label || t))}.`].filter(Boolean);
        return `
        <tr data-client-id="${c.id}">
          <td><button type="button" class="cartera__cliente">${esc(c.name)}</button><span class="text-sm text-muted">${esc(c.code || '')}</span></td>
          <td>${esc(SISTEMA[c.sourceSystem] || c.sourceSystem || '—')}</td>
          <td class="cartera__num">${e.controles}</td>
          <td>${cuenta(e.paneles.propios, e.paneles.total)}</td>
          <td>${cuenta(e.archivos.listos, e.archivos.total)}</td>
          <td class="cartera__falta">${falta.length ? esc(falta.join(' ')) : '<span class="text-muted">Nada</span>'}</td>
        </tr>`; }).join('')}</tbody>
    </table></div>
    <p class="text-sm text-muted cartera__nota">Tocá un cliente para editarlo. «Configuración propia» cuenta los paneles que se guardaron alguna vez; los demás corren con los
      valores de fábrica, que no siempre son los de ese cliente. «Columnas confirmadas» se mira en este navegador: lo que confirmó otra persona en el suyo no se ve acá.</p>`;
  marcarElegido(root, state);
}

/** Lo que cambió desde la última configuración publicada, y el botón que la baja. */
async function renderCambios(root) {
  const host = root.querySelector('#js-admin-cambios');
  if (!host) return;
  const cambios = cambiosSinPublicar(await buildSeedExport('admin'), await leerBase());
  const lineas = !cambios ? [] : [
    cambios.nuevos.length && `${cambios.nuevos.length === 1 ? 'Cliente nuevo' : 'Clientes nuevos'}: ${cambios.nuevos.join(', ')}.`,
    ...cambios.clientes.map(c => `${c.code}: cambió ${listar(c.campos.map(f => (f === 'name' ? 'el nombre' : NOMBRE_CAMPO_CLIENTE[f] || f)))}.`),
    ...cambios.configs.map(c => `${nombreConfig(c)}: ${c.sacada ? 'se sacó la configuración propia' : c.nueva ? 'configuración nueva' : 'configuración cambiada'}${
      c.claves.length ? ` (${c.claves.map(k => PARAM_DEFS[k]?.label || k).join(', ')})` : ''}.`),
  ].filter(Boolean);
  host.innerHTML = `
    <div class="card cartera__cambios">
      <div>
        <h3>${!cambios ? 'Configuración para el equipo' : lineas.length ? `Cambios sin publicar: ${lineas.length}` : 'No hay cambios sin publicar'}</h3>
        ${!cambios ? '<p class="text-sm text-muted">Este navegador todavía no aplicó ninguna configuración publicada, así que no hay contra qué comparar para decir qué cambió.</p>'
          : lineas.length ? `<ul>${lineas.map(l => `<li>${esc(l)}</li>`).join('')}</ul>`
            : '<p class="text-sm text-muted">Lo que tiene este navegador es lo mismo que la última configuración que aplicó.</p>'}
        ${cambios?.ausentes.length ? `<p class="text-sm text-muted">No van en el archivo porque se borraron en este navegador: ${esc(cambios.ausentes.join(', '))}. Quien ya los tiene no los pierde. Quien importe la cartera por primera vez no los va a recibir.</p>` : ''}
      </div>
      <button class="btn ${lineas.length ? 'btn--secondary' : 'btn--ghost'} btn--pill" id="js-admin-export-btn">${icon('bajar')} Bajar la configuración para el equipo</button>
    </div>`;
  host.querySelector('#js-admin-export-btn').addEventListener('click', handleExport);
}

const listar = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} y ${xs.at(-1)}` : xs[0]);
const nombreDelPanel = (clave) => nombreConfig({ clientCode: '', controlId: clave }).replace(/^ \/ /, '');

async function handleExport() {
  try {
    // Exportar desde un navegador atrasado sacaría de la configuración de todos
    // lo que se corrigió después (D-150).
    const publicado = await tryAutoLoadSeed();
    if (publicado && (await revisarSeedPublicado(publicado)).hayNovedad) {
      showToast('Este navegador no tiene la última configuración publicada. Andá al inicio, aplicala con el botón del aviso y volvé a exportar: si no, se perdería lo que se corrigió después.', 'warning', 0);
      return;
    }
    const seed = await buildSeedExport('admin');
    if (!await confirmarTextosLibres(textosLibres(seed))) return;
    downloadBlob(
      new Blob([JSON.stringify(seed, null, 2)], { type: 'application/json' }),
      `hya-controles-config.seed.v${seed.configVersion}.json`
    );
    showToast(`Seed v${seed.configVersion} exportado.`, 'success');
  } catch (err) {
    showToast(`No se pudo exportar la configuración. ${mensajeError(err)}`, 'danger');
  }
}

/**
 * El archivo lo ve todo el equipo y se publica con la app. Los campos de empleados
 * no salen, pero un motivo es texto libre y puede nombrar a alguien: se muestran
 * todos para que quien exporta los lea antes de bajar el archivo.
 * @returns {Promise<boolean>} si se sigue con el export
 */
function confirmarTextosLibres(textos) {
  if (!textos.length) return Promise.resolve(true);
  const nombreDe = (donde) => PARAM_DEFS[donde]?.label || CONTROL_REGISTRY[donde]?.label || donde;
  return new Promise(resolve => {
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML = `
      <div class="modal" role="dialog" aria-modal="true" aria-label="Revisar los motivos antes de exportar" style="max-width:640px;">
        <div class="modal__header"><h3>Revisá los motivos antes de exportar</h3></div>
        <div class="modal__body">
          <p style="margin-top:0;">
            ${textos.length === 1 ? 'El archivo lleva un motivo escrito a mano' : `El archivo lleva ${textos.length} motivos escritos a mano`}
            y lo ve todo el equipo. Fijate que ninguno nombre a un empleado ni traiga su legajo. Si hay que corregir
            uno, cancelá, cambialo y volvé a exportar.
          </p>
          <p class="text-sm text-muted">
            Los legajos y mails cargados en las configuraciones no salen: quedan en este navegador.
          </p>
          <ul id="js-export-textos" style="max-height:40vh;overflow:auto;margin:0;padding-left:var(--sp-5);">
            ${textos.map(t => `
              <li style="margin-bottom:var(--sp-2);">
                <span class="text-sm text-muted">${esc(t.cliente)} · ${esc(nombreDe(t.donde))}</span><br>${esc(t.texto)}
              </li>`).join('')}
          </ul>
        </div>
        <div class="modal__footer">
          <button type="button" class="btn btn--ghost" id="js-export-cancel">Cancelar</button>
          <button type="button" class="btn btn--primary" id="js-export-ok">Ya los revisé, exportar</button>
        </div>
      </div>
    `;
    const cerrar = (seguir) => {
      document.removeEventListener('keydown', onKey);
      overlay.remove();
      resolve(seguir);
    };
    const onKey = (e) => { if (e.key === 'Escape') cerrar(false); };
    document.addEventListener('keydown', onKey);
    overlay.querySelector('#js-export-ok').addEventListener('click', () => cerrar(true));
    overlay.querySelector('#js-export-cancel').addEventListener('click', () => cerrar(false));
    overlay.addEventListener('click', (e) => { if (e.target === overlay) cerrar(false); });
    document.body.appendChild(overlay);
    overlay.querySelector('#js-export-cancel').focus();
  });
}

/**
 * Panel para cambiar la contraseña. El hash queda en IndexedDB de ESTE
 * navegador: no hay servidor donde guardarlo ni a quién mandarlo por mail, así
 * que cada navegador del equipo la define una vez (ver D-013).
 */
async function renderPasswordChangePanel(root, { aviso = false } = {}) {
  const panel = root.querySelector('#js-admin-password-panel');
  if (!panel) return;
  const { usandoArranque } = await currentPasswordHash();

  panel.innerHTML = `
    <div class="card" style="padding:var(--sp-4);margin-bottom:var(--sp-4);">
      <h3 style="margin-top:0;">Cambiar contraseña de #/admin</h3>
      ${aviso ? `
        <p class="text-sm" style="color:var(--color-warning);margin-top:0;">
          ${icon('aviso')} Estás usando la contraseña de arranque, que está escrita en el código de un repo
          público. Cambiala por una tuya: queda guardada en este navegador y nunca se sube al repo.
        </p>` : ''}
      <p class="text-sm text-muted" style="margin-top:0;">
        Mínimo ${MIN_PASSWORD_LENGTH} caracteres — usá una frase, no una palabra. Se guarda sólo el
        hash, en este navegador. Si la olvidás, desde la pantalla de entrada podés volver a la de
        arranque: es una traba para no entrar sin querer, no una medida de seguridad.
      </p>
      ${puedeCalcularContrasena() ? '' : `<div class="alert alert--warning" role="alert" style="margin-bottom:var(--sp-3);"><div>${esc(SIN_HTTPS)}</div></div>`}
      <form id="js-admin-password-change-form" style="display:grid;gap:var(--sp-3);max-width:420px;">
        <div class="form-group" style="margin:0;">
          <label class="form-label">Contraseña nueva</label>
          <input type="password" class="form-input" id="js-admin-new-password" autocomplete="new-password">
        </div>
        <div class="form-group" style="margin:0;">
          <label class="form-label">Repetila</label>
          <input type="password" class="form-input" id="js-admin-new-password-2" autocomplete="new-password">
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:var(--sp-2);">
          <button type="submit" class="btn btn--secondary" ${puedeCalcularContrasena() ? '' : 'disabled'}>Guardar contraseña</button>
          <button type="button" class="btn btn--ghost" id="js-admin-password-cancel">Cancelar</button>
          ${usandoArranque ? '' : '<button type="button" class="btn btn--ghost" id="js-admin-password-reset">Volver a la contraseña de arranque</button>'}
        </div>
      </form>
    </div>
  `;

  panel.querySelector('#js-admin-password-cancel').addEventListener('click', () => {
    panel.innerHTML = '';
  });
  panel.querySelector('#js-admin-password-reset')?.addEventListener('click', async () => {
    if (await volverALaDeArranque()) await renderPasswordChangePanel(root, { aviso: true });
  });

  panel.querySelector('#js-admin-password-change-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const nueva  = panel.querySelector('#js-admin-new-password').value;
    const repite = panel.querySelector('#js-admin-new-password-2').value;

    if (nueva.trim().length < MIN_PASSWORD_LENGTH) {
      showToast(`La contraseña tiene que tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`, 'danger');
      return;
    }
    if (nueva !== repite) {
      showToast('Las dos contraseñas no coinciden.', 'danger');
      return;
    }

    try {
      await setConfig(ADMIN_PASSWORD_CONFIG_KEY, await sha256Hex(nueva));
    } catch (err) {
      showToast(`No se pudo guardar la contraseña. ${mensajeError(err)}`, 'danger');
      return;
    }
    panel.innerHTML = '';
    showToast('Contraseña actualizada en este navegador.', 'success');
  });
}

async function renderClientDetail(root, state) {
  const container = root.querySelector('#js-admin-client-detail');
  if (!container || !state.selectedClientId) return;

  const client = await getClient(state.selectedClientId);
  if (!client) { container.innerHTML = ''; return; }

  const [{ teamOptions, consultantOptions, cctOptions }, configs] = await Promise.all([
    buildClientCatalogs(),
    getControlConfigsForClient(client.code),
  ]);
  const configByControl = new Map(configs.map(c => [c.controlId, c]));
  const attrs = client.attributes || {};
  const forma = normalizarForma(client.vistaResultados);
  const opcionesDe = (ops, elegida) => Object.entries(ops).map(([k, t]) => `<option value="${k}"${k === elegida ? ' selected' : ''}>${esc(t)}</option>`).join('');
  const legajoKeyMode = isValidLegajoKeyMode(client.legajoKeyMode)
    ? client.legajoKeyMode
    : DEFAULT_LEGAJO_KEY_MODE;

  container.innerHTML = `
    <div class="card" style="padding:var(--sp-5);margin-top:var(--sp-4);">
    <h3 style="margin-top:0;">${esc(client.name)} <span class="text-sm text-muted">(${esc(client.code || '—')})</span></h3>

    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:var(--sp-3);">
      <div class="form-group">
        <label class="form-label">Sistema de origen</label>
        <select class="form-input" id="js-admin-source-system">
          <option value="meta4" ${client.sourceSystem === 'meta4' ? 'selected' : ''}>Meta4 / PeopleNet</option>
          <option value="axton" ${client.sourceSystem === 'axton' ? 'selected' : ''}>Axton IT</option>
        </select>
      </div>
      <div class="form-group">
        <label class="form-label">Equipo</label>
        <select class="form-input" id="js-admin-team">
          <option value="">Sin equipo</option>
          ${teamOptions.map(([code, label]) => `<option value="${esc(code)}" ${client.team === code ? 'selected' : ''}>${esc(label)}</option>`).join('')}
        </select>
      </div>
      <div class="form-group">
        <label class="form-label">Consultor/a</label>
        <select class="form-input" id="js-admin-consultant">
          <option value="">Sin consultor/a</option>
          ${consultantOptions.map(name => `<option value="${esc(name)}" ${client.consultant === name ? 'selected' : ''}>${esc(name)}</option>`).join('')}
        </select>
      </div>
      <div class="form-group">
        <label class="form-label">Dotación</label>
        <input type="number" class="form-input" id="js-admin-pays" min="0" value="${esc(client.pays ?? '')}">
      </div>
      <div class="form-group" style="grid-column:1/-1;">
        <label class="form-label">Diferencia a partir de ($)</label>
        <input type="text" class="form-input" id="js-admin-diff-tolerance" style="max-width:240px;"
               inputmode="decimal" autocomplete="off"
               value="${esc(String(resolveClientTolerance(client)))}">
        <p class="text-sm text-muted" style="margin:var(--sp-1) 0 0;">
          Debajo de este monto no se marca diferencia en ningún control de este
          cliente. También se edita al cargar los archivos, en «Tolerancia».
        </p>
        <div id="js-admin-efecto"></div>
      </div>
      <div class="form-group">
        <label class="form-label">Clave en la extracción de Meta4</label>
        <input type="text" class="form-input" id="js-admin-meta4-clave" autocomplete="off"
               value="${esc(client.meta4Clave || '')}" placeholder="${esc(client.code || '')}">
        <p class="text-sm text-muted" style="margin:var(--sp-1) 0 0;">
          Sólo si el paquete de extracción nombra a este cliente distinto que la app
          (la base TOYA de TPA, por ejemplo). Vacío = el código de la app.
        </p>
      </div>
      <div class="form-group" style="grid-column:1/-1;">
        <label class="form-label">Cómo se compara el legajo</label>
        <select class="form-input" id="js-admin-legajo-key">
          ${Object.values(LEGAJO_KEY_MODES).map(mode => `
            <option value="${esc(mode)}" ${legajoKeyMode === mode ? 'selected' : ''}>
              ${esc(LEGAJO_KEY_MODE_LABELS[mode])}
            </option>`).join('')}
        </select>
        <p class="text-sm text-muted" style="margin:var(--sp-1) 0 0;">
          Se aplica a todos los controles y entregables de este cliente. Cambialo sólo si
          los archivos del cliente rellenan el legajo con ceros de forma distinta entre sí.
        </p>
      </div>
      <div class="form-group" style="grid-column:1/-1;">
        <label class="form-label" for="js-admin-vista">Cómo se ven los resultados</label>
        <div style="display:flex;flex-wrap:wrap;gap:var(--sp-3);">
          <label class="text-sm">Vista
            <select class="form-input" id="js-admin-vista">${opcionesDe(VISTAS, forma.vista)}</select></label>
          <label class="text-sm">Se responde
            <select class="form-input" id="js-admin-respondo">${opcionesDe(RESPONDO, forma.respondo)}</select></label>
          <label class="text-sm">En rojo si pasa el (% de los legajos)
            <input type="number" class="form-input" id="js-admin-rojo" min="0" max="100" step="0.5" value="${esc(String(forma.rojoPct))}"></label>
        </div>
        <p class="text-sm text-muted" style="margin:var(--sp-1) 0 0;">
          Con esto arranca todo el equipo en los controles del paquete de este cliente. Cada analista puede elegir
          otra vista para sí, en su navegador. El porcentaje pinta las categorías de cada control; no cambia el color del control.
        </p>
      </div>
      <div class="form-group" style="grid-column:1/-1;">
        <label class="form-label">Convenios / CCTs</label>
        <select class="form-input" id="js-admin-ccts" multiple size="4">
          ${cctOptions.map(cct => `<option value="${esc(cct)}" ${(client.ccts || []).includes(cct) ? 'selected' : ''}>${esc(cct)}</option>`).join('')}
        </select>
      </div>
      <div class="form-group" style="grid-column:1/-1;">
        <label class="form-label">Atributos</label>
        <div style="display:flex;flex-wrap:wrap;gap:var(--sp-3);">
          <label style="display:flex;align-items:center;gap:6px;font-size:var(--text-sm);">
            <input type="checkbox" class="switch" id="js-admin-attr-pluriempleo" ${attrs.pluriempleo ? 'checked' : ''}> Pluriempleo
          </label>
          <label style="display:flex;align-items:center;gap:6px;font-size:var(--text-sm);">
            <input type="checkbox" class="switch" id="js-admin-attr-holding" ${attrs.holding ? 'checked' : ''}> Holding
          </label>
          <label style="display:flex;align-items:center;gap:6px;font-size:var(--text-sm);">
            <input type="checkbox" class="switch" id="js-admin-attr-paymentUsd" ${attrs.paymentUsd ? 'checked' : ''}> Pago en USD
          </label>
          <label style="display:flex;align-items:center;gap:6px;font-size:var(--text-sm);">
            <input type="checkbox" class="switch" id="js-admin-attr-retroactividad" ${attrs.retroactividad ? 'checked' : ''}> Retroactividad
          </label>
        </div>
      </div>
    </div>

    <button class="btn btn--primary" id="js-admin-save-client-btn" style="margin-top:var(--sp-3);">Guardar cliente</button>

    <h4 style="margin-top:var(--sp-5);">Configuración de controles</h4>
    <p class="text-sm text-muted" style="margin:0 0 var(--sp-2);">
      "Aplica hoy" es lo que decide el scope declarado en el código (<code>registry.js</code>).
      "Estado" es el override manual — "Forzado activo"/"Forzado no aplica" ganan por sobre el scope.
    </p>
    <div class="card" style="overflow-x:auto;">
      <table style="width:100%;border-collapse:collapse;">
        <thead>
          <tr style="text-align:left;">
            <th style="padding:var(--sp-2);">Control</th>
            <th style="padding:var(--sp-2);">Scope</th>
            <th style="padding:var(--sp-2);">Aplica hoy</th>
            <th style="padding:var(--sp-2);">Estado</th>
            <th style="padding:var(--sp-2);">Motivo (si es forzado)</th>
          </tr>
        </thead>
        <tbody>
          ${Object.values(CONTROL_REGISTRY).map(ctrl => {
            const cfg = configByControl.get(ctrl.id);
            const status = cfg?.status || 'sin_configurar';
            const applies = controlAppliesToClient(ctrl, client, cfg);
            return `
              <tr data-control-id="${esc(ctrl.id)}">
                <td style="padding:var(--sp-2);">${esc(ctrl.label)}</td>
                <td style="padding:var(--sp-2);" class="text-sm text-muted">${esc(scopeLabel(ctrl))}</td>
                <td style="padding:var(--sp-2);">
                  ${applies
                    ? '<span class="badge badge--success">Sí</span>'
                    : '<span class="badge badge--neutral">No</span>'}
                </td>
                <td style="padding:var(--sp-2);">
                  <select class="form-input js-control-status">
                    ${CONTROL_CONFIG_STATUSES.map(s => `<option value="${s.value}" ${status === s.value ? 'selected' : ''}>${s.label}</option>`).join('')}
                  </select>
                </td>
                <td style="padding:var(--sp-2);">
                  <input type="text" class="form-input js-control-reason" value="${esc(cfg?.overrideReason || '')}" placeholder="Obligatorio si el estado es forzado">
                </td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    </div>
    <button class="btn btn--secondary" id="js-admin-save-configs-btn" style="margin-top:var(--sp-3);">Guardar configuración de controles</button>
    </div>
  `;
  montarEfectoDelMonto(container.querySelector('#js-admin-diff-tolerance'), container.querySelector('#js-admin-efecto'), client.code);

  container.querySelector('#js-admin-save-client-btn').addEventListener('click', async () => {
    const ccts = Array.from(container.querySelector('#js-admin-ccts').selectedOptions).map(o => o.value);
    const paysValue = container.querySelector('#js-admin-pays').value;
    try {
      await updateClient(client.id, {
        sourceSystem: container.querySelector('#js-admin-source-system').value,
        legajoKeyMode: container.querySelector('#js-admin-legajo-key').value,
        meta4Clave:   container.querySelector('#js-admin-meta4-clave').value.trim(),
        vistaResultados: normalizarForma({
          vista: container.querySelector('#js-admin-vista').value,
          respondo: container.querySelector('#js-admin-respondo').value,
          rojoPct: container.querySelector('#js-admin-rojo').value,
        }),
        diffTolerance: normalizeTolerance(container.querySelector('#js-admin-diff-tolerance').value),
        team:         container.querySelector('#js-admin-team').value,
        consultant:   container.querySelector('#js-admin-consultant').value,
        ccts,
        pays: paysValue ? Number(paysValue) : null,
        attributes: {
          ...attrs,
          pluriempleo:    container.querySelector('#js-admin-attr-pluriempleo').checked,
          holding:        container.querySelector('#js-admin-attr-holding').checked,
          paymentUsd:     container.querySelector('#js-admin-attr-paymentUsd').checked,
          retroactividad: container.querySelector('#js-admin-attr-retroactividad').checked,
        },
      });
      showToast('Cliente actualizado.', 'success');
      await refrescarResumen(root, state);
    } catch (err) {
      showToast(`No se pudo guardar el cliente. ${mensajeError(err)}`, 'danger');
    }
  });

  container.querySelector('#js-admin-save-configs-btn').addEventListener('click', async () => {
    const rows = Array.from(container.querySelectorAll('tr[data-control-id]'));
    const forcedWithoutReason = rows.filter(row => {
      const status = row.querySelector('.js-control-status').value;
      const reason = row.querySelector('.js-control-reason').value.trim();
      return status.startsWith('forzado_') && !reason;
    });
    if (forcedWithoutReason.length) {
      showToast('Los estados "forzado" necesitan un motivo antes de guardar.', 'warning');
      return;
    }

    if (!await showConfirm('¿Guardar la configuración de controles de este cliente?', { confirmLabel: 'Guardar' })) return;

    try {
      for (const row of rows) {
        const controlId = row.dataset.controlId;
        const status = row.querySelector('.js-control-status').value;
        const overrideReason = row.querySelector('.js-control-reason').value.trim() || null;
        await saveControlConfig(client.code, controlId, { status, overrideReason });
      }
      showToast('Configuración de controles guardada.', 'success');
      await refrescarResumen(root, state);
    } catch (err) {
      showToast(`No se pudo guardar la configuración. ${mensajeError(err)}`, 'danger');
    }
  });
}

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
