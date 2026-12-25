// guideView.js — La Guía: una ventana que se abre encima de cualquier pantalla.
//
// Es una ventana y no una pantalla con su propia dirección a propósito: el analista la
// necesita con los archivos ya cargados en el Paso 2, y cambiar de pantalla los perdería.
//
// Se abre desde cualquier elemento con `data-guide` (el id del control, o vacío para la
// lista). El click lo escucha js/main.js, así una pantalla ofrece la Guía escribiendo el
// atributo, sin importar nada de acá.

import { CONTROL_REGISTRY } from '../controls/registry.js';
import { filterControlsForClient } from '../controls/scope.js';
import { NECESIDADES, ARCHIVOS_PERIODO } from '../controls/meta4Paquete.js';
import { getClient, getControlRun } from '../db.js';
import { GUIDE_CONTENT } from './content.js';
import { periodToLabel } from '../utils/dates.js';
import { FAQ, FAQ_TOPICS } from './faq.js';
import { buildScript, controlFiles, controlName } from './script.js';
import { mountPlayer } from './player.js';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const guided = () => Object.values(CONTROL_REGISTRY).filter(c => !c.hidden && GUIDE_CONTENT[c.id]);

// ── Buscador ─────────────────────────────────────────────────────────────────

const plain = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

// Palabras que están en cualquier pregunta: buscarlas dejaría la lista vacía por nada.
const FILLER = new Set('a al como con cruza cruzan cual cuando de del donde el en es esta hace hago la las lo los me mi no para por porque que se si su un una y'.split(' '));

const controlText = (c) => {
  const g = GUIDE_CONTENT[c.id];
  return plain([controlName(c), c.label, c.description, c.help.what, g.crosses.sentence, ...g.crosses.compares,
    ...controlFiles(c).map(f => f.name), ...(c.scopeMeta?.clients || []), ...g.onDiff, ...g.limits].join(' '));
};
const faqText = (f) => plain([f.question, ...f.answer, ...f.keywords].join(' '));

/** Controles y dudas que tienen todas las palabras buscadas; primero los que las tienen en el título. */
export function searchGuide(query) {
  const all = plain(query).split(/[^a-z0-9ñ]+/).filter(Boolean);
  const useful = all.filter(w => !FILLER.has(w));
  const words = useful.length ? useful : all;
  const pick = (items, text, title) => items
    .filter(it => { const t = text(it); return words.every(w => t.includes(w)); })
    .map(it => ({ it, hits: words.filter(w => plain(title(it)).includes(w)).length }))
    .sort((a, b) => b.hits - a.hits)
    .map(x => x.it);
  return {
    controls: pick(guided(), controlText, controlName),
    faqs: pick(FAQ, faqText, f => f.question),
  };
}

// ── Lista ────────────────────────────────────────────────────────────────────

// De qué cliente es la pantalla de atrás (sus controles van primero) y, si es un resultado, de qué mes.
async function screenBehind() {
  const [route, id] = window.location.hash.replace('#/', '').split('/');
  try {
    if (['controls', 'paquete-meta4', 'paquete-axton', 'checklist'].includes(route)) return { client: await getClient(Number(id)), period: null };
    if (route === 'control-results') {
      const run = await getControlRun(Number(id));
      return { client: await getClient(run?.clientId), period: run?.period || null };
    }
  } catch (err) { console.warn('[guía] no se pudo leer el cliente de la pantalla:', err); }
  return { client: null, period: null };
}

function groupsFor(client) {
  const groups = [];
  const add = (title, controls) => { if (controls.length) groups.push({ title, controls }); };
  let rest = guided();
  if (client) {
    // Los del paquete son de Meta4 en el catálogo, pero un cliente de Axton también los corre (D-178).
    const own = [...filterControlsForClient(rest, client), ...(client.sourceSystem === 'axton' ? rest.filter(c => c.paquete) : [])];
    add(`${client.name}`, own.filter(c => !c.paquete));
    add(`${client.name}, ${client.sourceSystem === 'axton' ? 'Paquete de Axton' : 'Paquete Meta4'}`, own.filter(c => c.paquete));
    rest = rest.filter(c => !own.includes(c));
  }
  add('Paquete de Meta4 o de Axton', rest.filter(c => c.paquete));
  add('Clientes de Axton', rest.filter(c => !c.paquete && c.scope === 'sistema'));
  const byClient = new Map();
  for (const c of rest.filter(x => x.scope === 'cliente')) {
    const code = c.scopeMeta.clients.join(', ');
    byClient.set(code, [...(byClient.get(code) || []), c]);
  }
  for (const [code, controls] of byClient) add(code, controls);
  return groups;
}

const controlItem = (c) => `<button type="button" class="g-item" data-control="${esc(c.id)}">${esc(controlName(c))}</button>`;
const faqItem = (f) => `<button type="button" class="g-item" data-faq="${esc(f.id)}">${esc(f.question)}</button>`;
const group = (title, items) => `<section class="g-group"><h4>${esc(title)}</h4>${items.join('')}</section>`;

function listHtml(state) {
  if (state.query.trim()) {
    const { controls, faqs } = searchGuide(state.query);
    if (!controls.length && !faqs.length) {
      return `<p class="g-empty">No encontré nada con «${esc(state.query.trim())}». Probá con una sola palabra: el nombre del control, un archivo o lo que dice el cartel.</p>`;
    }
    return (faqs.length ? group(`Dudas (${faqs.length})`, faqs.map(faqItem)) : '')
      + (controls.length ? group(`Controles (${controls.length})`, controls.map(controlItem)) : '');
  }
  if (state.tab === 'faq') {
    return Object.entries(FAQ_TOPICS).map(([id, title]) => group(title, FAQ.filter(f => f.topic === id).map(faqItem))).join('');
  }
  return groupsFor(state.client).map(g => group(g.title, g.controls.map(controlItem))).join('');
}

// ── Detalle ──────────────────────────────────────────────────────────────────

const bullets = (items) => `<ul>${items.map(i => `<li>${esc(i)}</li>`).join('')}</ul>`;

function controlHtml(c) {
  const g = GUIDE_CONTENT[c.id];
  const x = g.crosses;
  return `
    <header class="g-head"><h3>${esc(controlName(c))}</h3></header>
    <div class="js-player"></div>
    <div class="g-cards">
      <section class="g-card"><h4>${x.b ? 'Qué cruza' : 'Qué mira'}</h4>
        <dl class="g-sides"><div><dt>${esc(x.a.name)}</dt><dd>${esc(x.a.detail)}</dd></div>
          ${x.b ? `<div><dt>${esc(x.b.name)}</dt><dd>${esc(x.b.detail)}</dd></div>` : ''}</dl>
        <p>${x.b ? 'Se juntan por' : 'Ordenado por'} <b>${esc(x.key)}</b>.</p>
        <p class="g-tags">${x.compares.map(i => `<span>${esc(i)}</span>`).join('')}</p>
        ${x.output ? `<p>Arma: <b>${esc(x.output)}</b></p>` : ''}</section>
      <section class="g-card"><h4>Si marca algo</h4><ol>${g.onDiff.map(i => `<li>${esc(i)}</li>`).join('')}</ol></section>
      <section class="g-card g-card--limits"><h4>Lo que no mira</h4>${bullets(g.limits)}</section>
    </div>
    <details class="g-more"><summary>Cómo funciona, en detalle</summary><p>${esc(c.help.what)}</p></details>`;
}

const faqHtml = (f) => `
  <header class="g-head"><small>${esc(FAQ_TOPICS[f.topic])}</small><h3>${esc(f.question)}</h3></header>
  <div class="g-answer">${f.answer.map(p => `<p>${esc(p)}</p>`).join('')}</div>`;

// ── Pedir ayuda ──────────────────────────────────────────────────────────────

// El formulario de la Ticketera de Soporte de monday. Es interno: pide iniciar sesión.
const TICKETERA_URL = 'https://wkf.ms/4bu6hNR';

/** El texto del pedido. La app pone sólo dónde pasó: lo que vio lo escribe el analista. */
export function helpText({ control, client, period }) {
  return [`Cliente: ${client || ''}`, `Mes: ${period ? periodToLabel(period) : ''}`, `Control de la app: ${control || ''}`,
    'Qué esperaba: ', 'Qué salió: '].join('\n');
}

const helpHtml = (text) => `
  <header class="g-head"><h3>Pedir ayuda en la Ticketera</h3></header>
  <div class="g-answer">
    <p>Completá lo que falta. Si es de un empleado, alcanza con el legajo: no pongas su nombre ni su sueldo.</p>
    <textarea class="form-input g-help" rows="8" aria-label="Texto del pedido">${esc(text)}</textarea>
    <p><button type="button" class="btn btn--primary" data-act="ask">Copiar y abrir la Ticketera</button></p>
    <p>En el formulario pegá el texto en Descripción y elegí <b>Claude</b> en Software. Los archivos no se adjuntan solos.</p>
    <p role="status"></p>
  </div>`;

// ── Ventana ──────────────────────────────────────────────────────────────────

let openDialog = null;

async function askForHelp(detail) {
  const text = detail.querySelector('.g-help'), status = detail.querySelector('[role="status"]');
  let copied = true;
  try { await navigator.clipboard.writeText(text.value); }
  catch { copied = false; text.select(); }
  // Sin copiar no se abre: el analista llegaría al formulario con las manos vacías.
  if (!copied) { status.innerHTML = `No se pudo copiar solo. Copiá el texto marcado y <a href="${TICKETERA_URL}" target="_blank" rel="noopener">abrí la Ticketera</a>.`; return; }
  window.open(TICKETERA_URL, '_blank', 'noopener');
  status.innerHTML = `Copiado. Si la Ticketera no se abrió, <a href="${TICKETERA_URL}" target="_blank" rel="noopener">abrila acá</a>.`;
}

/** @param {string} [controlId] - abre directo en ese control; vacío, en la lista */
export async function openGuide(controlId) {
  if (openDialog) return;
  const dialog = document.createElement('dialog');
  openDialog = dialog;
  dialog.className = 'guide';
  dialog.setAttribute('aria-label', 'Guía de los controles');
  dialog.innerHTML = `
    <div class="g-top"><strong>Guía</strong>
      <input type="search" class="form-input g-search" placeholder="Buscá un control o una duda: sin comparar, falta columna, exportar…" aria-label="Buscar en la Guía">
      <button type="button" class="btn btn--ghost btn--sm" data-act="help">Pedir ayuda</button>
      <button type="button" class="modal__close g-close" aria-label="Cerrar la Guía">✕</button></div>
    <div class="g-main">
      <nav class="g-nav" aria-label="Índice de la Guía">
        <div class="g-tabs"><button type="button" data-tab="controls">Controles</button><button type="button" data-tab="faq">Dudas</button></div>
        <div class="g-list"></div></nav>
      <div class="g-detail" tabindex="-1"></div>
    </div>`;
  document.body.appendChild(dialog);

  const state = { tab: 'controls', query: '', client: null, period: null };
  const list = dialog.querySelector('.g-list'), detail = dialog.querySelector('.g-detail');
  let player = null, current = null;
  let picked = !!GUIDE_CONTENT[controlId];   // sin elegir, el control que se ve es sólo el primero de la lista

  function paintList() {
    list.innerHTML = listHtml(state);
    dialog.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-pressed', String(!state.query.trim() && b.dataset.tab === state.tab)));
    list.querySelectorAll('.g-item').forEach(b => {
      if ((b.dataset.control || b.dataset.faq) === current) b.setAttribute('aria-current', 'true');
    });
  }

  function show(id, html) {
    player?.destroy(); player = null;
    current = id;
    detail.innerHTML = html;
    detail.scrollTop = 0;
    paintList();
  }

  function showControl(id) {
    const c = CONTROL_REGISTRY[id];
    show(id, controlHtml(c));
    const periodFiles = (NECESIDADES[id]?.archivos || []).map(k => ARCHIVOS_PERIODO[k].label);
    player = mountPlayer(detail.querySelector('.js-player'), buildScript(c, GUIDE_CONTENT[id], { periodFiles }));
    list.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
  }

  dialog.addEventListener('click', (e) => {
    if (e.target === dialog || e.target.closest('.g-close')) { dialog.close(); return; }
    if (e.target.closest('[data-act="help"]')) {
      if (current === 'ayuda') return;   // ya está abierta: rehacerla borraría lo escrito
      const control = picked && CONTROL_REGISTRY[current];
      show('ayuda', helpHtml(helpText({ control: control && controlName(control), client: state.client?.name, period: state.period })));
      return;
    }
    if (e.target.closest('[data-act="ask"]')) { askForHelp(detail); return; }
    const tab = e.target.closest('[data-tab]');
    if (tab) { state.tab = tab.dataset.tab; state.query = ''; dialog.querySelector('.g-search').value = ''; paintList(); return; }
    const item = e.target.closest('.g-item');
    if (!item) return;
    picked = true;
    if (item.dataset.control) showControl(item.dataset.control);
    else show(item.dataset.faq, faqHtml(FAQ.find(f => f.id === item.dataset.faq)));
  });
  dialog.querySelector('.g-search').addEventListener('input', (e) => { state.query = e.target.value; paintList(); });
  // Las flechas y el Escape de acá adentro no son para la pantalla de atrás (el asistente
  // cambia de paso con ← y →).
  dialog.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.target.closest('input') || !player) return;
    if (e.key === 'ArrowRight') dialog.querySelector('[data-act="next"]').click();
    if (e.key === 'ArrowLeft')  dialog.querySelector('[data-act="prev"]').click();
  });
  dialog.addEventListener('close', () => { player?.destroy(); dialog.remove(); openDialog = null; });

  dialog.showModal();
  Object.assign(state, await screenBehind());
  if (!dialog.isConnected) return;       // se cerró mientras se leía el cliente
  const first = GUIDE_CONTENT[controlId] && !CONTROL_REGISTRY[controlId]?.hidden
    ? controlId : groupsFor(state.client)[0].controls[0].id;
  showControl(first);
}
