// player.js — Reproduce el paso a paso de un control como si fuera un video.
//
// Todo cuelga de un solo reloj (`t`, en ms dentro de la escena): dibujar un instante es
// aplicar los movimientos que ya pasaron. Por eso pausar es dejar de avanzar el reloj y
// saltar a una escena es ponerlo en cero, sin temporizadores sueltos que cancelar.
//
// Con voz, la escena espera a que termine de hablar. Una pausa corta la frase, y al seguir
// se la vuelve a leer desde el principio: las voces de Windows no retoman bien a la mitad.

import { drawScene } from './screens.js';
import { sceneMs } from './script.js';
import { speak, stopSpeaking, onVoicesReady } from './voice.js';

const VOICE_KEY = 'guide-voice';          // 'off' si el analista la apagó
const PAUSE_BETWEEN = 500;                // respiro entre una escena y la siguiente
const VOICE_LIMIT = 2.5;                  // si la voz no avisa que terminó, se sigue igual

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const ICON = {
  play:  '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M7 4.5v15l12-7.5z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>',
  again: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="M5 12a7 7 0 1 0 2.2-5.1M5 4v4h4"/></svg>',
};

/**
 * @param {HTMLElement} container - se reemplaza su contenido
 * @param {object[]} scenes - lo que devuelve buildScript()
 * @returns {{ destroy(): void, goTo(i: number, opts?: { play?: boolean }): void, toggle(): void }}
 */
export function mountPlayer(container, scenes) {
  container.innerHTML = `
    <div class="g-player">
      <div class="g-stage"><div class="g-canvas" aria-hidden="true"></div>
        <span class="g-cursor" aria-hidden="true"><svg viewBox="0 0 24 24" width="30" height="30"><path d="M5 2.5l14 11-6.4.9 3.6 6.6-2.8 1.5-3.5-6.7L5 20.5z"/></svg></span>
        <button type="button" class="g-cover" data-act="toggle"><span>${ICON.play}</span>Ver el paso a paso</button>
      </div>
      <p class="g-caption" aria-live="polite"></p>
      <div class="g-controls">
        <button type="button" class="g-ctl" data-act="prev" aria-label="Paso anterior">‹</button>
        <button type="button" class="g-ctl g-ctl--main" data-act="toggle"></button>
        <button type="button" class="g-ctl" data-act="next" aria-label="Paso siguiente">›</button>
        <span class="g-track">${scenes.map((s, i) => `<button type="button" data-go="${i}" aria-label="Paso ${i + 1}: ${esc(s.title)}" title="${esc(s.title)}"><i></i></button>`).join('')}</span>
        <span class="g-count"></span>
        <button type="button" class="g-ctl g-ctl--voice" data-act="voice" aria-pressed="false"></button>
      </div>
      <ol class="g-steps">${scenes.map((s, i) => `
        <li><button type="button" data-go="${i}"><b>${esc(s.title)}</b><span>${esc(s.text)}</span></button></li>`).join('')}</ol>
    </div>`;

  const $ = (sel) => container.querySelector(sel);
  const stage = $('.g-stage'), canvas = $('.g-canvas'), cursor = $('.g-cursor');
  const bars = [...container.querySelectorAll('.g-track i')];
  const stepButtons = [...container.querySelectorAll('.g-steps button')];

  let index = 0, t = 0, applied = 0, beats = [], playing = false, started = false, ended = false;
  let raf = 0, lastTick = 0, voice = null, speaking = false, turn = 0;
  let voiceOn = localStorage.getItem(VOICE_KEY) !== 'off';

  const usesVoice = () => voiceOn && !!voice;
  const duration = () => sceneMs(scenes[index]);

  function resize() {
    const scale = stage.clientWidth / 960;
    stage.style.setProperty('--g-scale', scale || 1);
  }
  const observer = new ResizeObserver(resize);
  observer.observe(stage);

  const target = (name) => canvas.querySelector(`[data-t="${name}"]`);

  function moveCursor(el) {
    const s = stage.getBoundingClientRect(), r = el.getBoundingClientRect();
    if (!r.width) return;
    // Un poco adentro del elemento, sin tapar el texto que está a la izquierda.
    cursor.style.left = `${(r.left - s.left + Math.min(r.width * 0.72, r.width - 10)) / s.width * 100}%`;
    cursor.style.top  = `${(r.top - s.top + r.height * 0.6) / s.height * 100}%`;
    cursor.classList.add('is-on');
  }

  function apply([, action, name]) {
    const el = target(name);
    if (!el) return;
    if (action === 'on')  el.classList.add('is-on');
    if (action === 'off') el.classList.remove('is-on');
    if (action === 'focus') el.classList.add('is-focus');
    if (action === 'point' || action === 'click') moveCursor(el);
    if (action === 'click') {
      el.classList.add('is-on');
      cursor.classList.remove('is-click');
      void cursor.offsetWidth;            // reinicia la animación del click
      cursor.classList.add('is-click');
    }
  }

  // El reloj llegó a `t`: se aplican los movimientos pendientes y se pinta la barra.
  function paint() {
    const p = Math.min(1, t / duration());
    while (applied < beats.length && beats[applied][0] <= p) apply(beats[applied++]);
    bars.forEach((b, i) => { b.style.transform = `scaleX(${i < index ? 1 : i > index ? 0 : p})`; });
  }

  function load(i) {
    index = Math.max(0, Math.min(scenes.length - 1, i));
    t = 0; applied = 0; ended = false;
    const drawn = drawScene(scenes[index]);
    beats = [...drawn.beats].sort((a, b) => a[0] - b[0]);
    canvas.innerHTML = drawn.html;
    cursor.classList.remove('is-on', 'is-click');
    $('.g-caption').textContent = scenes[index].text;
    $('.g-count').textContent = `${index + 1} de ${scenes.length}`;
    stepButtons.forEach((b, k) => {
      b.classList.toggle('is-now', k === index);
      if (k === index) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
    });
    paint();
  }

  function narrate() {
    const mine = ++turn;
    speaking = usesVoice();
    if (speaking) speak(scenes[index].text, voice, () => { if (mine === turn) speaking = false; });
  }

  function tick(now) {
    if (!playing) return;
    t += Math.min(100, now - lastTick);   // una pestaña que estuvo en segundo plano no saltea escenas
    lastTick = now;
    paint();
    const waiting = speaking && t < duration() * VOICE_LIMIT;
    if (t >= duration() + PAUSE_BETWEEN && !waiting) {
      if (index === scenes.length - 1) { ended = true; setPlaying(false); return; }
      load(index + 1);
      narrate();
    }
    raf = requestAnimationFrame(tick);
  }

  function setPlaying(value) {
    playing = value;
    cancelAnimationFrame(raf);
    if (playing) {
      if (ended) load(0);
      else if (!started || t >= duration() || (usesVoice() && t > 0)) load(index);
      started = true;
      narrate();
      lastTick = performance.now();
      raf = requestAnimationFrame(tick);
    } else {
      turn++; speaking = false; stopSpeaking();
    }
    paintControls();
  }

  // Parado en una escena se ve terminada, no en blanco: es lo que se quiere al saltar a un paso.
  function goTo(i, { play = playing } = {}) {
    turn++; speaking = false; stopSpeaking();
    started = true;
    load(i);
    if (play) setPlaying(true);
    else { playing = false; cancelAnimationFrame(raf); t = duration(); paint(); paintControls(); }
  }

  function paintControls() {
    const label = playing ? 'Pausar' : ended ? 'Ver de nuevo' : 'Reproducir';
    const main = container.querySelector('.g-ctl--main');
    main.innerHTML = playing ? ICON.pause : ended ? ICON.again : ICON.play;
    main.setAttribute('aria-label', label);
    main.title = label;
    $('.g-cover').hidden = started;
    const v = $('.g-ctl--voice');
    v.disabled = !voice;
    v.setAttribute('aria-pressed', String(usesVoice()));
    v.textContent = !voice ? 'Sin voz en esta PC' : voiceOn ? 'Voz: sí' : 'Voz: no';
    v.title = voice ? 'Prender o apagar la voz' : 'Windows no tiene instalada una voz en español. El paso a paso sigue con subtítulos.';
  }

  function toggle() { setPlaying(!playing); }

  function onClick(e) {
    const go = e.target.closest('[data-go]');
    if (go) { goTo(Number(go.dataset.go)); return; }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'toggle') toggle();
    if (act === 'prev') goTo(index - 1);
    if (act === 'next') goTo(index + 1);
    if (act === 'voice') {
      voiceOn = !voiceOn;
      localStorage.setItem(VOICE_KEY, voiceOn ? 'on' : 'off');
      if (!voiceOn) { turn++; speaking = false; stopSpeaking(); }
      else if (playing) { load(index); narrate(); }
      paintControls();
    }
  }
  container.addEventListener('click', onClick);

  const offVoices = onVoicesReady((v) => { voice = v; paintControls(); });
  resize();
  load(0);
  t = duration(); paint();                // de fondo de la tapa, la primera escena completa
  t = 0;
  bars[0].style.transform = 'scaleX(0)';
  paintControls();

  return {
    goTo, toggle,
    destroy() {
      playing = false; turn++;
      cancelAnimationFrame(raf);
      stopSpeaking(); offVoices(); observer.disconnect();
      container.removeEventListener('click', onClick);
    },
  };
}
