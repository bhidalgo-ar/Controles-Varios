// zonaDeArchivos.js — La zona única del Paso 2: se suelta todo junto y cada archivo va a su casillero (D-165)
//
// La zona no lee archivos: decide a quién le toca (`repartirArchivos.js`) y se lo entrega al casillero, que
// hace con él lo mismo que si se lo hubieran soltado encima. Lo que no se pudo decidir queda acá, preguntado.

import { conZipsAbiertos, entregarArchivos } from './fileUpload.js';
import { extensionsFor, fileTypeLabel, reporteDe } from './fileTypes.js';
import { losQueCambia, lugaresDe, repartir, respuestasDe, sePuedeRecordar, trasResponder } from './repartirArchivos.js';
import { olvidarNombre, recordarReporte, reporteRecordado } from './nombresRecordados.js';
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
const CAMBIA_O_SUMA = 'Ya hay un archivo de este reporte. ¿Lo cambiás por éste o lo sumás?';
const SOLO_SUMA = 'Ya hay un archivo de este reporte. ¿Sumás éste?';

/** ¿Está libre el casillero? Uno que está leyendo o preguntando no lo está: pisarlo perdería lo que ya se contestó. Uno que no se pudo leer sí. */
const comoEsta = (h) => ({
  id: h.id, fileType: h.fileType, varios: h.varios, ocupado: h.ocupado?.() ?? ['leyendo', 'preguntando', 'cargado'].includes(h.el.dataset.estado),
  cargado: h.el.dataset.estado === 'cargado' && !h.porPeriodo, leyendo: h.el.dataset.estado === 'leyendo' && !h.porPeriodo, archivos: h.archivos?.() || [],
});

// La zona que está hoy en pantalla para cada lista de preguntas. El paso se redibuja con cada archivo que termina, y
// lo elegido en un selector que quedó abierto de antes tiene que ir a los casilleros de ahora.
const enPantalla = new WeakMap();

/**
 * @param {HTMLElement} host
 * @param {object} opts
 *   huecos    {Array} casilleros en pantalla: { id, fileType, nombre, para, varios, el, ocupado? }
 *             `archivos()` son los nombres de los que tiene cargados; `porPeriodo`, que junta uno por mes
 *             Con uno solo la zona no se dibuja (no hay qué repartir), pero las preguntas sí
 *   preguntas {Array} lo que quedó sin repartir; vive en el state del asistente porque el paso se redibuja
 *             cada vez que un archivo cambia lo que otro panel puede ofrecer. Se modifica en el lugar.
 *   clientCode {string} de quién son los archivos, para recordar lo que se conteste
 *   alCambiar {function} avisa que cambiaron las preguntas pendientes
 */
export function montarZonaDeArchivos(host, { huecos, preguntas, clientCode = '', alCambiar = () => {} }) {
  const porId = new Map(huecos.map(h => [h.id, h]));
  // Todo lo de un casillero va de una vez: el que junta varios archivos los lee como una sola tanda.
  const entregar = (entregas, elegido, seVan = new Map()) => {
    const sabidas = elegido ? [] : entregas.filter(e => e.sabido);
    if (sabidas.length) { entregar(sabidas, true); entregar(entregas.filter(e => !e.sabido), false); return; }
    const porHueco = new Map();
    for (const { file, huecos: ids } of entregas) for (const id of ids) porHueco.set(id, [...(porHueco.get(id) || []), file]);
    for (const [id, files] of porHueco) {
      const h = porId.get(id);
      if (!h) continue;
      entregarArchivos(h.el, files, { elegido, reemplaza: seVan.get(id) });
    }
  };

  /** Lo que entra mientras hay preguntas abiertas: contestar «cambia» en otra no lo puede sacar. */
  const anotar = (entregas) => preguntas.forEach(p => {
    p.entraron = new Map(p.entraron);
    for (const { file, huecos: ids } of entregas) for (const id of ids) p.entraron.set(id, [...(p.entraron.get(id) || []), file.name]);
  });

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

  const recordado = (file) => reporteRecordado(clientCode, file.name);
  const extensiones = [...new Set(huecos.flatMap(h => extensionsFor(h.fileType)))];
  const noSirve = (f) => showToast(`"${f.name}" no sirve para ninguno de estos controles: esperan un Excel${extensiones.includes('.csv') ? ' o un .csv' : ''}.`, 'warning');
  const recibir = (files) => {
    if (!files.length) return;
    if (enPantalla.get(preguntas) !== recibir) { enPantalla.get(preguntas)(files); return; }
    const r = repartir(files, huecos.map(comoEsta), recordado);
    r.rechazados.forEach(noSirve);
    preguntas.push(...r.preguntas);
    anotar(r.entregas);
    preguntas.afuera = [...(preguntas.afuera || []), ...r.afuera];
    preguntas.sabidos = [...(preguntas.sabidos || []), ...r.entregas.filter(e => e.sabido).map(e => ({ file: e.file, huecos: e.huecos }))];
    // Primero lo que se pregunta: entregar un archivo puede redibujar el paso entero.
    pintarPreguntas();
    repartirEntregas(r.entregas);
  };
  enPantalla.set(preguntas, recibir);

  const lugar = (id) => porId.get(id)?.para || porId.get(id)?.nombre;
  const responder = (pregunta, id, accion) => {
    if (id && sePuedeRecordar(pregunta, id, huecos)) recordarReporte(clientCode, pregunta.file.name, reporteDe(porId.get(id).fileType));
    const ahora = huecos.map(comoEsta);
    const respuesta = [{ file: pregunta.file, huecos: id ? lugaresDe(pregunta, id, ahora, accion) : [] }];
    const seVan = accion !== 'cambia' ? undefined
      : new Map(respuesta[0].huecos.map(h => [h, losQueCambia(pregunta, ahora.find(x => x.id === h))]));
    const r = id ? trasResponder(preguntas, pregunta, id, ahora, accion)
      : { preguntas: preguntas.filter(p => p !== pregunta), entregas: [], sobrantes: [] };
    preguntas.splice(0, preguntas.length, ...r.preguntas);
    anotar([...respuesta, ...r.entregas]);
    // Se dice dónde: el mismo archivo pudo entrar en otro control que junta varios.
    r.sobrantes.forEach(({ file, candidatos }) => showToast(`"${file.name}" no se usó en ${candidatos.map(lugar).join(' y ')}: ese lugar ya lo ocupó otro archivo.`, 'info'));
    pintarPreguntas();
    if (id === 'catalogo') entregarCatalogo(respuesta, true);
    else if (id) entregar(respuesta, true, seVan);
    entregar(r.entregas, false);
    if (id !== 'catalogo' && preguntas.esperan?.length && !preguntaPorCatalogo()) soltarLosQueEsperan();
  };

  host.innerHTML = `
    <div class="zona" data-zona ${huecos.length > 1 ? '' : 'hidden'} role="button" tabindex="0" aria-label="Elegir todos los archivos juntos">
      <span class="dropzone__icon" aria-hidden="true">${icon('subir')}</span>
      <div>
        <div class="zona__titulo" data-zona-titulo>Soltá acá todos los archivos juntos</div>
        <div class="zona__ayuda">En cualquier orden, sueltos o en un ZIP, o hacé clic para elegirlos. La app reconoce cuál es cada uno por el nombre.</div>
      </div>
      <input type="file" multiple hidden accept="${esc([...extensiones, '.zip'].join(','))}" data-zona-input>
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
  input.addEventListener('change', () => { const files = [...input.files]; input.value = ''; conZipsAbiertos(files, recibir); });
  zona.addEventListener('dragover', (e) => { e.preventDefault(); arrastrando(true); });
  zona.addEventListener('dragleave', (e) => { if (!zona.contains(e.relatedTarget)) arrastrando(false); });
  zona.addEventListener('drop', (e) => { e.preventDefault(); arrastrando(false); conZipsAbiertos(e.dataTransfer.files, recibir); });

  /** Qué le pasa a lo que ya está. Si «cambia» no saca todo, dice cuál: nadie puede perder otro mes sin haberlo leído. */
  const quePasa = (p, lugares, accion) => {
    if (accion === 'suma') return lugares.some(h => h.archivos.length > 1) ? ': se suma a los que están' : ': se suma al que está';
    if (accion !== 'cambia') return '';
    const seVan = lugares.map(h => losQueCambia(p, h)), nombres = [...new Set(seVan.flat())];
    if (lugares.some((h, i) => seVan[i].length < h.archivos.length)) return `: cambia ${nombres.map(n => `«${n}»`).join(' y ')}`;
    const n = Math.max(nombres.length, ...seVan.map(x => x.length));
    return n > 1 ? `: cambia los ${n} que están` : ': cambia el que está';
  };
  /** Un botón por respuesta. Si dos controles piden el mismo reporte, el que llena los dos lugares nombra a los dos. */
  const botonesDe = (p) => {
    const respuestas = respuestasDe(p, huecos.map(comoEsta));
    return respuestas.map(({ ids, accion }) => {
      const h = porId.get(ids[0]);
      const hayOtro = respuestas.some(r => r.ids !== ids && r.ids.some(id => porId.get(id).nombre === h.nombre));
      const para = [...new Set(ids.map(id => porId.get(id).para).filter(Boolean))].join(' y ');
      return { id: ids[0], accion, texto: `${h.nombre}${(hayOtro || ids.length > 1) && para ? ` (${para})` : ''}${p.motivo === 'reemplaza' && respuestas.length === 1 && accion === 'cambia' ? '' : quePasa(p, ids.map(id => comoEsta(porId.get(id))), accion)}` };
    });
  };
  /** ¿El archivo que se ubicó solo sigue en su lugar? Si se lo cambió por otro, el renglón que lo dice miente. */
  const sigueAhi = ({ file, huecos: ids }) => ids.map(id => porId.get(id)).filter(Boolean)
    .some(h => !h.archivos || ['leyendo', 'preguntando'].includes(h.el.dataset.estado) || h.archivos().includes(file.name));
  function pintarPreguntas() {
    const lista = host.querySelector('[data-zona-preguntas]');
    lista.innerHTML = preguntas.map((p, i) => {
      const botones = botonesDe(p);
      const texto = p.motivo !== 'reemplaza' || !botones.some(b => b.accion === 'suma') ? PREGUNTA[p.motivo]
        : botones.some(b => b.accion === 'cambia') ? CAMBIA_O_SUMA : SOLO_SUMA;
      return `
      <div class="zona-pregunta" data-zona-pregunta>
        <div class="zona-pregunta__que"><span class="dropzone__file">${esc(p.file.name)}</span><strong>${esc(texto)}</strong></div>
        <div class="pregunta__chips">
          ${botones.map(b => `<button type="button" class="legxctrl__chip" data-zona-es="${i}" data-hueco-id="${esc(b.id)}" data-accion="${b.accion}">${esc(b.texto)}</button>`).join('')}
          <button type="button" class="ctrl-link" data-zona-es="${i}">No usarlo</button>
        </div>
      </div>`;
    }).join('') + (preguntas.esperan?.length && preguntaPorCatalogo()
      ? `<p class="text-muted" data-zona-esperan style="font-size:var(--text-sm);">Los otros archivos se leen cuando contestes: el catálogo dice cómo se llaman sus columnas.</p>` : '')
      + (preguntas.some(p => p.candidatos.some(id => sePuedeRecordar(p, id, huecos)))
        ? '<p class="zona-resto">Lo que elijas queda para la próxima vez que venga un archivo con ese nombre.</p>' : '')
      + (preguntas.length > 1 ? '<p class="zona-resto"><button type="button" class="ctrl-link" data-zona-ninguno>No usar ninguno de estos</button></p>' : '')
      + (preguntas.sabidos || []).map((s, i) => (!sigueAhi(s) ? '' : `<p class="zona-resto" data-zona-sabido><span class="dropzone__file">${esc(s.file.name)}</span> fue a
        <strong>${esc(fileTypeLabel(s.huecos.map(id => porId.get(id)).find(Boolean)?.fileType))}</strong>, como lo elegiste otra vez.
        <button type="button" class="ctrl-link" data-zona-no-es="${i}">No es ése</button></p>`)).join('')
      + (preguntas.afuera?.length ? `<p class="zona-resto" data-zona-afuera>Quedaron afuera, porque ningún control elegido los pide:
        ${preguntas.afuera.map(f => `<span class="dropzone__file">${esc(f.name)}</span>`).join(', ')}.
        <button type="button" class="ctrl-link" data-zona-revisar>Alguno sí va</button></p>` : '');
    lista.querySelector('[data-zona-ninguno]')?.addEventListener('click', () => {
      preguntas.splice(0);
      pintarPreguntas();
      if (preguntas.esperan?.length) soltarLosQueEsperan();
    });
    lista.querySelector('[data-zona-revisar]')?.addEventListener('click', () => {
      const todos = huecos.map(h => h.id);
      preguntas.push(...preguntas.afuera.map(file => ({ file, motivo: 'nombre', candidatos: todos })));
      preguntas.afuera = [];
      pintarPreguntas();
    });
    lista.querySelectorAll('[data-zona-no-es]').forEach(btn => btn.addEventListener('click', () => {
      const [{ file, huecos: ids }] = preguntas.sabidos.splice(Number(btn.dataset.zonaNoEs), 1);
      olvidarNombre(clientCode, file.name);
      const otros = huecos.filter(h => !ids.includes(h.id)).map(h => h.id);
      if (otros.length) preguntas.push({ file, motivo: 'nombre', candidatos: otros });
      pintarPreguntas();
      showToast(ids.some(id => porId.get(id)?.varios) ? `Elegí qué es «${file.name}» y sacalo con la ✕ de donde había quedado: si no, se suma.`
        : `Elegí qué es «${file.name}». Sigue cargado donde estaba hasta que pongas ahí el que va.`, 'warning');
    }));
    lista.querySelectorAll('[data-zona-es]').forEach(btn => btn.addEventListener('click', () => {
      const p = preguntas[Number(btn.dataset.zonaEs)];
      if (p) responder(p, btn.dataset.huecoId || null, btn.dataset.accion ?? null);
    }));
    alCambiar();
  }

  // Si cambiaron los controles elegidos, un archivo que esperaba respuesta puede tener otros lugares, o ninguno.
  const lugares = huecos.map(h => h.id).sort().join('|');
  if ((preguntas.length || preguntas.afuera?.length) && preguntas.lugares !== lugares) {
    const r = repartir([...preguntas.map(p => p.file), ...(preguntas.afuera || [])], huecos.map(comoEsta), recordado);
    preguntas.sabidos = (preguntas.sabidos || []).filter(s => s.huecos.some(id => porId.has(id)));
    r.rechazados.forEach(noSirve);
    preguntas.afuera = r.afuera;
    const entraron = new Map(preguntas.map(p => [p.file, p.entraron]));
    preguntas.splice(0, preguntas.length, ...[...r.preguntas,
      ...r.entregas.map(e => ({ file: e.file, motivo: 'cambio', candidatos: e.huecos }))].map(p => ({ ...p, entraron: entraron.get(p.file) })));
  }
  preguntas.lugares = lugares;
  // Lo que dice cada botón depende de cómo está el lugar: si uno se carga mientras se pregunta, deja de estar libre.
  const repintar = () => { if ((preguntas.length || preguntas.sabidos?.length) && enPantalla.get(preguntas) === recibir) pintarPreguntas(); };
  // Y otra vez enseguida: el aviso sale un instante antes de que el asistente guarde el archivo.
  huecos.forEach(h => h.el.addEventListener('estado-casillero', () => { repintar(); queueMicrotask(repintar); }));
  pintarPreguntas();
  // Si con estos controles ya no hay nada que contestar del catálogo, los que esperaban siguen.
  if (preguntas.esperan?.length && !preguntaPorCatalogo() && porId.get('catalogo')?.el.dataset.estado !== 'leyendo') soltarLosQueEsperan();
  return { recibir };
}
