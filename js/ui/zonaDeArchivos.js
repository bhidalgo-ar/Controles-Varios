// zonaDeArchivos.js — La zona única del Paso 2: se suelta todo junto y cada archivo va a su casillero (D-165)
//
// La zona no lee archivos: decide a quién le toca (`repartirArchivos.js`) y se lo entrega al casillero, que
// hace con él lo mismo que si se lo hubieran soltado encima. Lo que no se pudo decidir queda acá, preguntado.

import { entregarArchivos } from './fileUpload.js';
import { extensionsFor } from './fileTypes.js';
import { repartir, trasResponder } from './repartirArchivos.js';
import { showToast } from './toast.js';
import { icon } from './icons.js';

const esc = (str) => String(str ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const PREGUNTA = {
  nombre:    'El nombre no dice qué archivo es. ¿Cuál es?',
  varios:    'Por el nombre puede ser más de uno. ¿Cuál es?',
  repetido:  'Hay más de un archivo para el mismo lugar. ¿Usás éste?',
  cambio:    'Cambiaste los controles mientras se preguntaba por éste. ¿Es para acá?',
  reemplaza: 'Ese lugar ya tiene un archivo. ¿Lo cambiás por éste?',
};

/** ¿Está libre el casillero? Uno que está leyendo o preguntando no lo está: pisarlo perdería lo que ya se contestó. Uno que no se pudo leer sí. */
const comoEsta = (h) => ({ id: h.id, fileType: h.fileType, varios: h.varios, ocupado: h.ocupado?.() ?? ['leyendo', 'preguntando', 'cargado'].includes(h.el.dataset.estado) });

// La zona que está hoy en pantalla para cada lista de preguntas. El paso se redibuja con cada archivo que termina, y
// lo elegido en un selector que quedó abierto de antes tiene que ir a los casilleros de ahora.
const enPantalla = new WeakMap();

/**
 * @param {HTMLElement} host
 * @param {object} opts
 *   huecos    {Array} casilleros en pantalla: { id, fileType, nombre, para, varios, el, ocupado? }
 *             Con uno solo la zona no se dibuja (no hay qué repartir), pero las preguntas sí
 *   preguntas {Array} lo que quedó sin repartir; vive en el state del asistente porque el paso se redibuja
 *             cada vez que un archivo cambia lo que otro panel puede ofrecer. Se modifica en el lugar.
 *   alCambiar {function} avisa que cambiaron las preguntas pendientes
 */
export function montarZonaDeArchivos(host, { huecos, preguntas, alCambiar = () => {} }) {
  const porId = new Map(huecos.map(h => [h.id, h]));
  // Todo lo de un casillero va de una vez: el que junta varios archivos los lee como una sola tanda.
  const entregar = (entregas, elegido) => {
    const porHueco = new Map();
    for (const { file, huecos: ids } of entregas) for (const id of ids) porHueco.set(id, [...(porHueco.get(id) || []), file]);
    for (const [id, files] of porHueco) {
      const h = porId.get(id);
      if (!h) continue;
      entregarArchivos(h.el, files, { elegido });
    }
  };

  // El catálogo propio dice cómo se llaman las columnas de los demás: si viene en la misma tanda, se lee primero, y
  // si hay que contestar algo sobre él, los demás esperan (`preguntas.esperan`).
  const repartirEntregas = (entregas) => {
    const delCatalogo = entregas.filter(e => e.huecos.includes('catalogo'));
    const resto = entregas.filter(e => !delCatalogo.includes(e));
    if (!resto.length || (!delCatalogo.length && !preguntaPorCatalogo())) { entregar(entregas, false); return; }
    preguntas.esperan = [...(preguntas.esperan || []), ...resto.map(e => e.file)];
    if (delCatalogo.length) entregarCatalogo(delCatalogo, false);
    else pintarPreguntas();
  };
  const preguntaPorCatalogo = () => preguntas.some(p => p.candidatos.includes('catalogo') && p.motivo !== 'nombre');
  const entregarCatalogo = (entregas, elegido) => {
    const { el } = porId.get('catalogo');
    entregar(entregas, elegido);
    const alTerminar = ({ detail }) => {
      if (detail === 'leyendo') return;
      el.removeEventListener('estado-casillero', alTerminar);
      // Después de que el asistente guarde el catálogo: el aviso sale un instante antes.
      queueMicrotask(soltarLosQueEsperan);
    };
    el.addEventListener('estado-casillero', alTerminar);
  };
  // Se vuelven a repartir y no se entregan directo: en el medio pudo entrar otro archivo en ese lugar.
  const soltarLosQueEsperan = () => {
    const files = preguntas.esperan || [];
    preguntas.esperan = [];
    recibir(files);
  };

  const extensiones = [...new Set(huecos.flatMap(h => extensionsFor(h.fileType)))];
  const noSirve = (f) => showToast(`"${f.name}" no sirve para ninguno de estos controles: esperan un Excel${extensiones.includes('.csv') ? ' o un .csv' : ''}.`, 'warning');
  const recibir = (files) => {
    if (!files.length) return;
    if (enPantalla.get(preguntas) !== recibir) { enPantalla.get(preguntas)(files); return; }
    const r = repartir(files, huecos.map(comoEsta));
    r.rechazados.forEach(noSirve);
    preguntas.push(...r.preguntas);
    // Primero lo que se pregunta: entregar un archivo puede redibujar el paso entero.
    pintarPreguntas();
    repartirEntregas(r.entregas);
  };
  enPantalla.set(preguntas, recibir);

  const responder = (pregunta, id) => {
    const r = id ? trasResponder(preguntas, pregunta, id, huecos.map(comoEsta))
      : { preguntas: preguntas.filter(p => p !== pregunta), entregas: [], sobrantes: [] };
    preguntas.splice(0, preguntas.length, ...r.preguntas);
    r.sobrantes.forEach(f => showToast(`"${f.name}" no se usó: ese lugar ya lo ocupó otro archivo.`, 'info'));
    pintarPreguntas();
    const respuesta = [{ file: pregunta.file, huecos: [id] }];
    if (id === 'catalogo') entregarCatalogo(respuesta, true);
    else if (id) entregar(respuesta, true);
    entregar(r.entregas, false);
    if (id !== 'catalogo' && preguntas.esperan?.length && !preguntaPorCatalogo()) soltarLosQueEsperan();
  };

  host.innerHTML = `
    <div class="zona" data-zona ${huecos.length > 1 ? '' : 'hidden'} role="button" tabindex="0" aria-label="Elegir todos los archivos juntos">
      <span class="dropzone__icon" aria-hidden="true">${icon('subir')}</span>
      <div>
        <div class="zona__titulo" data-zona-titulo>Soltá acá todos los archivos juntos</div>
        <div class="zona__ayuda">En cualquier orden, o hacé clic para elegirlos. La app reconoce cuál es cada uno por el nombre.</div>
      </div>
      <input type="file" multiple hidden accept="${esc(extensiones.join(','))}" data-zona-input>
    </div>
    <div data-zona-preguntas aria-live="polite"></div>
  `;

  const zona = host.querySelector('[data-zona]'), input = host.querySelector('[data-zona-input]'), titulo = host.querySelector('[data-zona-titulo]');
  const arrastrando = (si) => {
    zona.classList.toggle('zona--encima', si);
    titulo.textContent = si ? 'Soltalos: cada uno va a su lugar' : 'Soltá acá todos los archivos juntos';
  };
  zona.addEventListener('click', (e) => { if (e.target !== input) input.click(); });
  zona.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } });
  input.addEventListener('change', () => { const files = [...input.files]; input.value = ''; recibir(files); });
  zona.addEventListener('dragover', (e) => { e.preventDefault(); arrastrando(true); });
  zona.addEventListener('dragleave', (e) => { if (!zona.contains(e.relatedTarget)) arrastrando(false); });
  zona.addEventListener('drop', (e) => { e.preventDefault(); arrastrando(false); recibir([...e.dataTransfer.files]); });

  function pintarPreguntas() {
    const nombre = (id, candidatos) => {
      const h = porId.get(id);
      const repetido = candidatos.some(c => c !== id && porId.get(c)?.nombre === h.nombre);
      return repetido && h.para ? `${h.nombre} (${h.para})` : h.nombre;
    };
    const lista = host.querySelector('[data-zona-preguntas]');
    lista.innerHTML = preguntas.map((p, i) => `
      <div class="zona-pregunta" data-zona-pregunta>
        <div class="zona-pregunta__que"><span class="dropzone__file">${esc(p.file.name)}</span><strong>${esc(PREGUNTA[p.motivo])}</strong></div>
        <div class="pregunta__chips">
          ${p.candidatos.filter(id => porId.has(id)).map(id => `<button type="button" class="legxctrl__chip" data-zona-es="${i}" data-hueco-id="${esc(id)}">${esc(nombre(id, p.candidatos))}</button>`).join('')}
          <button type="button" class="ctrl-link" data-zona-es="${i}">No usarlo</button>
        </div>
      </div>`).join('') + (preguntas.esperan?.length && preguntaPorCatalogo()
      ? `<p class="text-muted" data-zona-esperan style="font-size:var(--text-sm);">Los otros archivos se leen cuando contestes: el catálogo dice cómo se llaman sus columnas.</p>` : '');
    lista.querySelectorAll('[data-zona-es]').forEach(btn => btn.addEventListener('click', () => {
      const p = preguntas[Number(btn.dataset.zonaEs)];
      if (p) responder(p, btn.dataset.huecoId || null);
    }));
    alCambiar();
  }

  // Si cambiaron los controles elegidos, un archivo que esperaba respuesta puede tener otros lugares, o ninguno.
  const lugares = huecos.map(h => h.id).sort().join('|');
  if (preguntas.length && preguntas.lugares !== lugares) {
    const r = repartir(preguntas.map(p => p.file), huecos.map(comoEsta));
    r.rechazados.forEach(noSirve);
    preguntas.splice(0, preguntas.length, ...r.preguntas,
      ...r.entregas.map(e => ({ file: e.file, motivo: 'cambio', candidatos: e.huecos })));
  }
  preguntas.lugares = lugares;
  pintarPreguntas();
  // Si con estos controles ya no hay nada que contestar del catálogo, los que esperaban siguen.
  if (preguntas.esperan?.length && !preguntaPorCatalogo() && porId.get('catalogo')?.el.dataset.estado !== 'leyendo') soltarLosQueEsperan();
  return { recibir };
}
