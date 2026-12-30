// screens.js — Los dibujos de la Guía: una versión simplificada de cada pantalla de la app.
//
// Son dibujos y no capturas a propósito: salen de los datos de la escena (script.js), así que
// un control que cambia de nombre o suma un archivo cambia su dibujo solo. Si cambia una
// pantalla de verdad, se toca una función de acá y se actualizan todos los controles.
//
// Cada pantalla devuelve { html, beats }. Los `beats` son lo que se mueve:
//   [cuándo, qué, a quién]
//     cuándo  de 0 a 1, en proporción a lo que dura la escena
//     qué     'on' aparece o se marca · 'off' se apaga · 'point' el puntero va hasta ahí ·
//             'click' el puntero va y aprieta (y queda marcado)
//     a quién el valor de `data-t` del elemento
// El lienzo mide siempre 960 × 540; player.js lo escala.

import { icon } from '../ui/icons.js';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const CLIENT = 'Banfield';
const STEPS  = ['Controles', 'Archivos', 'Ejecutar'];

/** La ventana de la app: barra de arriba y contenido. `step` null = una pantalla sin pasos. */
function app({ step = null, meta = '', action = '', body }) {
  const steps = step === null ? '' : `<span class="gs-steps">${STEPS.map((s, i) => `
    <span class="gs-step ${i === step ? 'is-now' : i < step ? 'is-done' : ''}"><i>${i < step ? '✓' : i + 1}</i>${s}</span>`).join('')}</span>`;
  return `
    <div class="gs-app">
      <div class="gs-bar">
        <img class="gs-logo" src="assets/marca/isotipo.svg" alt=""><span class="gs-pill">Controles Nómina</span>
        ${meta === null ? '' : `<b>${CLIENT}</b><span class="gs-muted">${esc(meta)}</span>`}${steps}
        <span class="gs-gap"></span>${action}
      </div>
      <div class="gs-body">${body}</div>
    </div>`;
}

const button = (label, t = '', cls = '') => `<span class="gs-btn ${cls}" ${t ? `data-t="${t}"` : ''}>${esc(label)}</span>`;

/** Reparte n apariciones parejas entre `from` y `to`. */
const spread = (n, from, to) => Array.from({ length: n }, (_, i) => from + (n > 1 ? (to - from) * i / (n - 1) : 0));

const SCREEN = {
  crosses(d) {
    const file = (f, t, side) => `
      <div class="gs-doc gs-doc--${side}" data-t="${t}">
        <span class="gs-doc__icon" aria-hidden="true"></span>
        <b>${esc(f.name)}</b><span>${esc(f.detail)}</span>
      </div>`;
    const right = d.b ? file(d.b, 'b', 'b')
      : d.output ? `<div class="gs-doc gs-doc--out" data-t="b"><span class="gs-doc__icon" aria-hidden="true"></span><b>Lo que arma</b><span>${esc(d.output)}</span></div>`
        : '';
    return {
      html: `
        <div class="gs-cross ${right ? '' : 'gs-cross--one'}">
          ${file(d.a, 'a', 'a')}
          <div class="gs-cross__mid" data-t="mid"><span>${d.b ? 'Se juntan por' : 'Ordenado por'}</span><b>${esc(d.key)}</b><i class="gs-flow" aria-hidden="true"></i></div>
          ${right}
        </div>
        <div class="gs-chips">${d.compares.map((c, i) => `<span class="gs-chip" data-t="c${i}">${esc(c)}</span>`).join('')}</div>`,
      beats: [[0.04, 'on', 'a'], [0.2, 'on', 'mid'], ...(right ? [[0.34, 'on', 'b']] : []),
        ...spread(d.compares.length, 0.46, 0.84).map((at, i) => [at, 'on', `c${i}`])],
    };
  },

  download(d) {
    const files = d.files.slice(0, 3);
    return {
      html: `
        <div class="gs-dl">
          <div class="gs-origin"><b>${esc(d.origin)}</b><span>${d.origin === 'Cliente' ? 'lo manda' : 'de donde sale'}</span></div>
          <div class="gs-dl__lane">${files.map((f, i) => `<div class="gs-file gs-file--fly" data-t="f${i}"><i></i>${esc(f.name)}</div>`).join('')}</div>
          <div class="gs-folder" data-t="folder"><i></i><b>Tu carpeta del mes</b></div>
        </div>`,
      beats: [...spread(files.length, 0.12, 0.6).map((at, i) => [at, 'on', `f${i}`]), [0.78, 'on', 'folder']],
    };
  },

  pick(d) {
    return {
      html: `
        <div class="gs-layer is-on" data-t="home">${app({ meta: null, body: `
          <h4>Clientes</h4>
          <div class="gs-table">
            <div class="gs-tr"><b>${CLIENT}</b><span class="gs-muted">Sin correr este mes</span>${button('Elegir controles', 'exec', 'gs-btn--main')}</div>
            <div class="gs-tr gs-tr--ghost"><i></i><i></i><i></i></div>
            <div class="gs-tr gs-tr--ghost"><i></i><i></i><i></i></div>
          </div>` })}</div>
        <div class="gs-layer" data-t="list">${app({ step: 0, action: button('Siguiente', 'next', 'gs-btn--main'), body: `
          <h4>Elegí los controles a correr</h4>
          <div class="gs-ctrl gs-ctrl--ghost"><i class="gs-box"></i><span></span></div>
          <div class="gs-ctrl" data-t="ctrl"><i class="gs-box"></i><b>${esc(d.name)}</b>
            <span class="gs-tags">${d.files.slice(0, 3).map(f => `<em class="${f.optional ? 'is-opt' : ''}">${esc(f.name)}</em>`).join('')}</span></div>
          <div class="gs-ctrl gs-ctrl--ghost"><i class="gs-box"></i><span></span></div>` })}</div>`,
      beats: [[0.08, 'point', 'exec'], [0.26, 'click', 'exec'], [0.36, 'on', 'list'], [0.36, 'off', 'home'],
        [0.46, 'point', 'ctrl'], [0.58, 'click', 'ctrl'], [0.72, 'point', 'next'], [0.86, 'click', 'next']],
    };
  },

  files(d) {
    const zones = d.files.slice(0, 5);
    const now = d.now.filter(i => i < zones.length);
    return {
      html: app({ step: 1, action: button('Siguiente', 'next', 'gs-btn--main'), body: `
        <h4>Cargá los archivos del control</h4>
        ${zones.length > 1 ? '<div class="gs-note">Podés soltarlos todos juntos: cada uno va a su lugar</div>' : ''}
        <div class="gs-drops">${zones.map((f, i) => `
          <div class="gs-drop ${f.optional ? 'gs-drop--opt' : ''} ${d.done.includes(i) ? 'is-on' : ''}" data-t="z${i}">
            <i class="gs-drop__icon"></i><span><b>${esc(f.name)}</b><small>${f.optional ? 'opcional' : 'obligatorio'}</small></span>
          </div>`).join('')}</div>` }),
      beats: spread(now.length, 0.14, 0.66).flatMap((at, k) => [[at, 'point', `z${now[k]}`], [at + 0.13, 'click', `z${now[k]}`]]),
    };
  },

  config(d) {
    const fields = d.fields.slice(0, 4);
    return {
      html: app({ step: d.panel === 'Parámetros del cliente' ? null : 1, meta: d.panel === 'Parámetros del cliente' ? '· Paquete Meta4' : '', body: `
        <div class="gs-panel"><h4>${esc(d.panel)}</h4>
          ${fields.map((f, i) => `<div class="gs-field" data-t="f${i}"><span>${esc(f)}</span><em></em></div>`).join('')}
        </div>` }),
      beats: spread(fields.length, 0.12, 0.72).flatMap((at, i) => [[at, 'point', `f${i}`], [at + 0.1, 'click', `f${i}`]]),
    };
  },

  run(d) {
    return {
      html: app({ step: 2, body: `
        <h4>Período y ejecución</h4>
        <div class="gs-field is-on"><span>Período</span><em></em></div>
        <div class="gs-note">${esc(d.name)}</div>
        <div class="gs-runline">${button('▶ Ejecutar', 'go', 'gs-btn--main gs-btn--big')}<span class="gs-progress" data-t="bar"><i></i></span></div>` }),
      beats: [[0.16, 'point', 'go'], [0.38, 'click', 'go'], [0.46, 'on', 'bar']],
    };
  },

  result(d) { return results(d, false); },
  example(d) { return results(d, true); },

  export(d) {
    return {
      html: app({ meta: '· Resultados · Planilla completa', body: `
        <div class="gs-cardhead"><h4>${esc(d.name)}</h4><span class="gs-menuhost"><span class="gs-btn gs-btn--main" data-t="exp">${icon('bajar')} Exportar ▾</span>
          <span class="gs-menu" data-t="menu"><em data-t="xl">${esc(d.menu)}</em></span></span></div><div class="gs-lines"><i></i><i></i><i></i><i></i></div>
        <div class="gs-file gs-file--land" data-t="file"><i></i>${esc(d.output || 'La tabla del control, con todos los casos')}</div>` }),
      beats: [[0.1, 'point', 'exp'], [0.28, 'click', 'exp'], [0.34, 'on', 'menu'], [0.44, 'point', 'xl'], [0.6, 'click', 'xl'], [0.7, 'on', 'file']],
    };
  },

  request() {
    const cells = ['Cliente', 'Período', 'Tipo de liquidación', 'Versión'];
    const values = [CLIENT, '2026-11', 'Mensual', '1'];
    return {
      html: `
        <div class="gs-board"><h4>Extracciones Meta4 <small>monday</small></h4>
          <div class="gs-board__row gs-board__row--head">${cells.map(c => `<span>${c}</span>`).join('')}<span>Estado</span></div>
          <div class="gs-board__row">${values.map((v, i) => `<span class="gs-cell" data-t="v${i}"><b>${v}</b></span>`).join('')}
            <span class="gs-status" data-t="st"><b>Pedir</b></span></div>
        </div>`,
      beats: [...values.map((_, i) => [0.12 + i * 0.13, 'on', `v${i}`]), [0.68, 'point', 'st'], [0.8, 'click', 'st']],
    };
  },

  openPackage() {
    return {
      html: app({ meta: null, body: `
        <h4>Clientes</h4>
        <div class="gs-table">
          <div class="gs-tr"><b>${CLIENT}</b><span class="gs-muted">Sin correr este mes</span>${button('Elegir controles', '', 'gs-btn--main')}
            <span class="gs-menuhost">${button('⋯', 'dots')}<span class="gs-menu" data-t="menu"><em>Elegir controles</em><em data-t="pk">Paquete Meta4</em><em>Estado mensual</em></span></span></div>
          <div class="gs-tr gs-tr--ghost"><i></i><i></i><i></i></div>
        </div>` }),
      beats: [[0.14, 'point', 'dots'], [0.34, 'click', 'dots'], [0.4, 'on', 'menu'], [0.54, 'point', 'pk'], [0.76, 'click', 'pk']],
    };
  },

  dropPackage() {
    const facts = [['Cliente', CLIENT], ['Período', 'Noviembre 2026'], ['Tipo', 'Mensual'], ['Versión', 'v1']];
    return {
      html: app({ meta: '· Paquete Meta4', body: `
        <div class="gs-drop gs-drop--wide" data-t="zone"><i class="gs-drop__icon"></i><span><b>Soltá acá los archivos del mes</b><small>BANFIELD 2026-11 Mensual v1</small></span></div>
        <div class="gs-facts">${facts.map(([k, v], i) => `<span class="gs-fact" data-t="k${i}"><small>${k}</small><b>${v}</b></span>`).join('')}</div>` }),
      beats: [[0.12, 'point', 'zone'], [0.32, 'click', 'zone'], ...facts.map((_, i) => [0.46 + i * 0.1, 'on', `k${i}`])],
    };
  },

  periodFiles(d) {
    return {
      html: app({ meta: '· Paquete Meta4', body: `
        <h4>Archivos pendientes</h4>
        <div class="gs-drops gs-drops--one">${d.files.map((f, i) => `
          <div class="gs-drop" data-t="z${i}"><i class="gs-drop__icon"></i><span><b>${esc(f)}</b><small>no viene en el paquete</small></span></div>`).join('')}</div>` }),
      beats: d.files.flatMap((_, i) => [[0.2 + i * 0.3, 'point', `z${i}`], [0.42 + i * 0.3, 'click', `z${i}`]]),
    };
  },

  runPackage(d) {
    return {
      html: app({ meta: '· Paquete Meta4', body: `
        <h4>Controles</h4>
        <div class="gs-ctrl is-on" data-t="ctrl"><i class="gs-box"></i><b>${esc(d.name)}</b><span class="gs-tags"><em>listo</em></span></div>
        <div class="gs-ctrl gs-ctrl--ghost"><i class="gs-box"></i><span></span></div>
        <div class="gs-runline">${button('▶ Ejecutar', 'go', 'gs-btn--main gs-btn--big')}<span class="gs-progress" data-t="bar"><i></i></span></div>` }),
      beats: [[0.12, 'point', 'ctrl'], [0.46, 'point', 'go'], [0.62, 'click', 'go'], [0.68, 'on', 'bar']],
    };
  },
};

// La tabla del ejemplo. `reading` = la escena que explica la diferencia: las filas entran de a
// una y el puntero termina en la primera que no cierra.
function results(d, reading) {
  const first = d.rows.findIndex(r => r.state !== 'ok');
  const mark  = { ok: '✓', diff: '✗', warn: '?' };
  return {
    html: app({ meta: '· Resultados', body: `
      <h4>${esc(d.name)}</h4>${reading ? `<p class="gs-sub">${esc(d.title)}</p>` : ''}
      <table class="gs-grid"><thead><tr><th></th>${d.columns.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead>
        <tbody>${d.rows.map((r, i) => `<tr class="gs-row gs-row--${r.state}" data-t="r${i}"><td><i>${mark[r.state]}</i></td>${r.cells.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody>
      </table>` }),
    beats: [...spread(d.rows.length, 0.06, reading ? 0.3 : 0.5).map((at, i) => [at, 'on', `r${i}`]),
      [reading ? 0.42 : 0.66, 'point', `r${first}`], [reading ? 0.52 : 0.8, 'focus', `r${first}`]],
  };
}

export const SCREEN_NAMES = Object.keys(SCREEN);

export function drawScene(scene) {
  const draw = SCREEN[scene.screen];
  if (!draw) throw new Error(`La Guía no sabe dibujar la pantalla "${scene.screen}".`);
  return draw(scene.data);
}
