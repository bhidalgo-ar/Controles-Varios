// fileUpload.js — Pantalla de carga de un archivo Excel con mapeo de columnas

import { readFileAsArrayBuffer } from '../utils/validators.js';
import { showToast } from './toast.js';
import { mergeParsedFiles, headersMismatch } from '../parsers/mergeFiles.js';
import { getFileProfile, saveFileProfile } from '../db.js';
import { blocksProgress, necessityOfKey, typeOfKey, NECESSITY, OMITIDO, esOmitido } from '../exports/contracts.js';
import { columnValuesFromMatrix, columnHintHtml } from './columnHints.js';
import { unreadableAmountsOf } from './runWarnings.js';
import {
  fieldsFor,
  fileTypeLabel,
  isFixedFormat,
  hasNameMapping,
  metaLineFor,
  detectHeadersFor,
  parseFor,
  flowFor,
  dropLabelFor,
  dropHintFor,
  siglasFor,
  nameMatchesSiglas,
  multiCopyFor,
  mergeFor,
  isAcceptedFile,
  fileFormatFor,
  loArmoLaApp,
  mismoReporteQue,
} from './fileTypes.js';
import { icon } from './icons.js';
import { abrirZips, hayZip } from '../utils/abrirZip.js';
import { candidatas, columnasPorResolver } from './columnasPorResolver.js';
import { mensajeError } from '../utils/mensajeError.js';

// Qué pantalla de carga le toca a cada `flow` declarado en la ficha (o en el
// slot del registry, D-109). Las dos siguen siendo funciones distintas porque
// hacen cosas distintas —la multi junta archivos y avisa filas duplicadas,
// Acumuladores pide un período por archivo— pero ya no se eligen por nombre de
// archivo cableado. `'single'` no está acá: es el
// camino normal de `initFileUploadStep`, no una pantalla aparte.
//
// El mapa vive de este lado y no en la ficha a propósito: si `fileTypes.js`
// importara estas funciones, cerraría el ciclo `fileUpload → fileTypes →
// fileUpload`, que es la clase de cosa que sólo rompe en el navegador (D-045).
const MULTI_UPLOADS = {
  'multi':         initMultiUpload,
  'multi-periodo': initAcumuladoresMultiUpload,
};

// Cómo se le entrega un archivo a cada casillero desde afuera: la zona única del Paso 2 reparte lo que se
// soltó junto (D-165). Cada pantalla del casillero deja acá qué hace con un archivo que llega.
const receptores = new WeakMap();
const escuchas = new WeakMap();
// Qué lectura manda en cada casillero. Si llega otro archivo mientras se lee uno, el primero termina después y
// pisaría al que el analista eligió último.
const lecturas = new WeakMap();
const nuevaLectura = (container) => {
  const turno = Symbol('lectura');
  lecturas.set(container, turno);
  return () => lecturas.get(container) === turno;
};

/**
 * El casillero que está hoy en pantalla en el lugar de éste. El paso se redibuja cuando otro archivo termina de
 * cargar, y un selector de archivos abierto en ese momento le entrega lo elegido a un casillero que ya no se ve.
 */
const enPantalla = (container) => (container.isConnected || !container.dataset.hueco ? container
  : [...document.querySelectorAll('[data-hueco]')].find(el => el.dataset.hueco === container.dataset.hueco) || container);

/**
 * Le entrega archivos a un casillero ya montado, como si se los hubieran soltado encima.
 * `elegido`: el analista ya dijo que es éste, así que no se le vuelve a preguntar por la sigla del nombre.
 * `reemplaza`: en un casillero que junta varios, los nombres de los que éstos vienen a cambiar. Los demás quedan.
 */
export function entregarArchivos(container, files, { elegido = false, reemplaza = [] } = {}) {
  const el = enPantalla(container);
  // Un renglón opcional está plegado hasta que se lo piden, y ahí recién se arma: que se abra antes de recibir.
  el.dispatchEvent(new CustomEvent('llega-archivo'));
  receptores.get(el)?.(files, { elegido, reemplaza });
}

/** Lo que se eligió o se soltó, con los ZIP ya abiertos: sigue con los archivos de adentro (D-215). */
export async function conZipsAbiertos(elegidos, seguir) {
  const lista = [...elegidos];
  if (!lista.length) return;
  if (!hayZip(lista)) { seguir(lista); return; }
  // Si mientras se abre se pasa a otro cliente, lo de adentro no puede caer en los casilleros de ése.
  let seFue = false;
  const irse = () => { seFue = true; };
  window.addEventListener('hashchange', irse, { once: true });
  const cerrarAviso = showToast('Abriendo el ZIP…', 'info', 0);
  let r;
  try { r = await abrirZips(lista); } finally { cerrarAviso(); window.removeEventListener('hashchange', irse); }
  if (seFue) { showToast(`No se cargó ${lista.map(f => f.name).join(', ')}: saliste de la pantalla antes de que se terminara de abrir.`, 'warning'); return; }
  r.errores.forEach(e => showToast(e, 'danger', 0));
  if (r.files.length) seguir(r.files);
}

// Los que armó la propia app y alguien dijo que igual se usan: no se vuelve a preguntar por ellos.
const usarIgual = new WeakSet();
const DE_LA_APP = {
  autor:  'lo armó esta app, no es el archivo del cliente.',
  nombre: 'se llama como los que arma esta app. Fijate que sea el del cliente.',
};

/**
 * Corta con un error que se entiende si el archivo no trae nada que leer. Sin esto se pedía elegir columnas que no hay.
 * Los formatos sin columnas para elegir los revisa su propio lector. Exportada para `tests/lecturaComun.test.js`.
 */
export function revisarQueTraigaDatos(fileType, { headers, preview }) {
  const campos = fieldsFor(fileType).length;
  if (!campos) return;
  const conTitulo = headers.filter(h => h && !/^__EMPTY(_\d+)?$/.test(h)).length;
  if (!conTitulo && !preview?.length) throw new Error('El archivo está vacío. Volvé a bajarlo.');
  if (!conTitulo) throw new Error('La primera fila no trae los títulos de las columnas. Fijate que sea el reporte que corresponde.');
  if (campos > 1 && headers.length < 2) throw new Error('Trae una sola columna, así que no parece una planilla. Fijate que sea el reporte que corresponde.');
  if (!preview?.length) throw new Error('Trae los títulos pero ninguna fila. Volvé a bajarlo.');
}

/** Los títulos y las primeras filas, o un error que dice por qué no se puede leer. */
function leerEncabezados(fileType, arrayBuffer) {
  if (arrayBuffer.byteLength === 0) throw new Error('El archivo está vacío (pesa 0 bytes). Volvé a bajarlo.');
  const leido = detectHeadersFor(fileType, arrayBuffer);
  revisarQueTraigaDatos(fileType, leido);
  return leido;
}

/** En qué está un casillero: 'vacio' | 'leyendo' | 'preguntando' | 'cargado' | 'error'. */
const marcar = (container, estado) => {
  container.dataset.estado = estado;
  container.dispatchEvent(new CustomEvent('estado-casillero', { detail: estado }));
};

/**
 * Inicializa el paso de carga de archivo dentro de un contenedor.
 *
 * @param {HTMLElement} container
 * @param {object} opts
 *   clientCode   {string}         - code del cliente (para buscar/guardar perfil, T10)
 *   fileType     {string}         - Tipo de archivo
 *   existingData {object|null}    - Datos ya cargados en esta sesión (null = primera vez)
 *   onComplete   {function(data)} - Se llama cuando el archivo está parseado y listo
 *   required     {boolean}        - si es obligatorio para la corrida; sólo pinta el
 *                                   tag de la zona de drop (quién bloquea el avance
 *                                   lo sigue decidiendo `canGoNext` del wizard).
 *                                   Sin declarar, no se pinta ningún tag
 *   dudosas      {function}       - (headers, mapping) → claves que la auto-detección no puede
 *                                   dar por buenas (`dudosasFor`); sólo se mira con `asistido`
 *   asistido     {boolean}        - el casillero es un renglón de la lista del Paso 2 y sólo
 *                                   pregunta las columnas que no pudo resolver (D-165)
 */
export async function initFileUploadStep(container, { clientCode, fileType, existingData, onComplete, autoDetect, dudosas = null, required, asistido = false, flow: slotFlow = null }) {
  // Cómo se sube este tipo lo declara su ficha, no un `if` por nombre de
  // archivo: un tipo multi-archivo nuevo declara su `flow` y funciona sin tocar
  // nada de acá. Un `flow` sin implementación corta con un error que lo nombra
  // en vez de caer al flujo de un archivo por slot, que es lo que un default
  // silencioso haría — y el analista subiría UN mes donde el control espera N.
  const flow = flowFor(fileType, slotFlow);
  if (flow !== 'single') {
    const initMultiUpload = MULTI_UPLOADS[flow];
    if (!initMultiUpload) {
      renderError(container,
        `El tipo de archivo "${fileTypeLabel(fileType)}" declara un flujo de carga que la app no sabe manejar ("${flow}").`,
        () => {});
      return;
    }
    initMultiUpload(container, { clientCode, fileType, existingData, onComplete, autoDetect, dudosas, required, asistido });
    return;
  }

  const vaciar = () => initFileUploadStep(container, { clientCode, fileType, existingData: null, onComplete, autoDetect, dudosas, required, asistido });
  // Cambiar un archivo saca el que estaba también para el asistente: si el nuevo no se puede leer o queda a medio
  // contestar, el control no puede salir con el anterior mientras la pantalla muestra otra cosa.
  const cambiar = () => { onComplete(null); if (container.isConnected) vaciar(); };

  if (existingData) {
    renderAlreadyLoaded(container, existingData, cambiar, onComplete);
    return;
  }

  renderDropZone(container, fileType, async (file, { siglaMismatch = false } = {}) => {
    const sigue = nuevaLectura(container);
    renderLoadingProgress(container, 'reading', 0, { fileName: file.name });

    let arrayBuffer;
    try {
      arrayBuffer = await readFileAsArrayBuffer(file, (pct) => {
        if (sigue()) updateReadingProgress(container, pct);
      });
    } catch (err) {
      if (sigue()) renderError(container, mensajeError(err), vaciar);
      return;
    }
    if (!sigue()) return;

    renderLoadingProgress(container, 'parsing', 0, { fileName: file.name });

    const deLaApp = loArmoLaApp(fileType, file.name, arrayBuffer);
    if (deLaApp && !usarIgual.has(file)) {
      const usarlo = await new Promise(seguir => renderDeLaAppWarning(container, file, deLaApp, { onKeep: () => seguir(true), onOther: () => seguir(false) }));
      if (!sigue()) return;
      if (!usarlo) { vaciar(); return; }
      usarIgual.add(file);
      renderLoadingProgress(container, 'parsing', 0, { fileName: file.name });
    }

    let headers, preview;
    try {
      ({ headers, preview } = leerEncabezados(fileType, arrayBuffer));
    } catch (err) {
      renderError(container, `No se pudo leer el ${fileFormatFor(fileType).corto}. ${mensajeError(err)}`,
        vaciar);
      return;
    }

    // Formatos fijos (sin mapping de columnas): lo declara la ficha del tipo.
    // Ojo: NO es lo mismo que "no tiene campos" — `acreditaciones_file` no tiene
    // ninguno y aun así pasa por la pantalla de confirmación (ver fileTypes.js).
    if (isFixedFormat(fileType)) {
      renderLoadingProgress(container, 'parsing', 0, { fileName: file.name });
      try {
        const result = parseFor(fileType, arrayBuffer, null);
        const data = { ...result, mapping: {}, fileName: file.name, fileType, siglaMismatch, deLaApp };
        renderAlreadyLoaded(
          container,
          data,
          cambiar,
          onComplete
        );
      } catch (err) {
        renderError(container, `No se pudo procesar el archivo. ${mensajeError(err)}`,
          vaciar);
      }
      return;
    }

    let initial, preguntar;
    const mirarColumnas = async () => {
      initial = await resolveInitialMapping(clientCode, fileType, headers, autoDetect);
      preguntar = asistido
        ? columnasPorResolver({ fileType, fields: fieldsFor(fileType), headers, preview, mapping: initial.savedMapping, ...initial, dudosas: dudosas?.(headers, initial.savedMapping) })
        : null;
    };
    try {
      await mirarColumnas();
    } catch (err) {
      if (sigue()) renderError(container, `No se pudieron leer las columnas guardadas de este cliente. ${mensajeError(err)}`, vaciar);
      return;
    }
    if (!sigue()) return;

    const procesar = async (mapping, { confirmado }) => {
      renderLoadingProgress(container, 'parsing', 0, { fileName: file.name });
      try {
        const result = parseFor(fileType, arrayBuffer, mapping);
        // Se guarda lo que alguien confirmó. Lo que la app reconoció sola se vuelve a reconocer el mes que
        // viene: guardarlo lo haría pasar por una decisión del analista, que siempre gana (D-039).
        if (confirmado) await confirmarColumnas(container, clientCode, fileType, mapping);
        if (!sigue()) return;

        // `preview` viaja junto con `headers` para que el panel de remapeo
        // pueda mostrar la muestra de valores de cada columna sin volver a
        // parsear el workbook. Vive en memoria y no se persiste (igual que
        // `arrayBuffer`): son filas de un archivo con datos de empleados.
        // `siglaMismatch` viaja con los datos del archivo: el aviso no
        // desaparece al confirmar el mapeo — sigue visible en el casillero
        // cargado, que es donde el analista lo va a volver a ver antes de
        // ejecutar (D-036: avisa, no traba).
        const data = { ...result, mapping, fileName: file.name, fileType, headers, preview, arrayBuffer, clientCode, siglaMismatch, deLaApp };

        renderAlreadyLoaded(
          container,
          data,
          cambiar,
          onComplete
        );

      } catch (err) {
        renderError(container, `No se pudo procesar el archivo. ${mensajeError(err)}`, () => showMappingForm(null));
      }
    };
    // El formulario se vuelve a mostrar a sí mismo cuando el parseo falla. Antes
    // la rama de error reimplementaba el handler un nivel más adentro, y la
    // copia perdía dos cosas: `autoDetected` (después de un error los campos que
    // decían "✓ auto" pasaban a "↺ sesión anterior", informando un perfil
    // guardado que no existe) y `autoDetect` (al cancelar y volver a subir el
    // mismo archivo había que mapear las columnas a mano).
    const showMappingForm = (soloEstas) => {
      renderMappingForm(container, {
        headers, preview, fileType, ...initial,
        fileName: file.name, preguntar: soloEstas,
        onConfirm: (mapping) => procesar(mapping, { confirmado: true }),
        onCancel: vaciar,
      });
      if (soloEstas?.size) siSeConfirmanEnOtro(container, { clientCode, fileType }, async () => {
        await mirarColumnas().catch(() => {});
        if (sigue()) await seguir();
      });
    };
    const seguir = async () => {
      if (nadaQuePreguntar(fileType, preguntar, { siglaMismatch })) await procesar(mapeoResuelto(fileType, initial.savedMapping), { confirmado: false });
      else showMappingForm(preguntar);
    };
    await seguir();
  }, { required, asistido });
}

/**
 * ¿El archivo se puede procesar sin mostrarle nada al analista? Si el tipo tiene columnas, cuando no quedó
 * ninguna por resolver. Si no tiene (los exports de Axton, que se leen por su forma), la pantalla de
 * confirmación sólo servía para ver que fuera el archivo correcto: se saltea si el nombre ya lo dice, y las
 * primeras filas se pueden ver igual una vez cargado.
 */
function nadaQuePreguntar(fileType, preguntar, { siglaMismatch }) {
  if (!preguntar || preguntar.size) return false;
  return fieldsFor(fileType).length > 0 || (siglasFor(fileType).length > 0 && !siglaMismatch);
}

/** El mapeo tal como lo devolvería el formulario sin tocar nada: sólo los campos del tipo que tienen valor. */
function mapeoResuelto(fileType, mapping) {
  const claves = [...fieldsFor(fileType).map(f => f.key), ...(hasNameMapping(fileType) ? ['nombreApellidoColumn', 'apellidoColumn', 'nombreColumn'] : [])];
  return Object.fromEntries(claves.filter(k => mapping?.[k]).map(k => [k, mapping[k]]));
}

/**
 * Lo que ya se contestó para el mismo reporte en otro casillero (el Tabulado de este mes y el del mes anterior).
 * Sirve sólo si este archivo trae todas esas columnas: si no, no son el mismo formato y se reconoce de cero.
 */
async function perfilDelMismoReporte(clientCode, fileType, headers) {
  for (const otro of mismoReporteQue(fileType)) {
    const mapping = alignSavedMapping((await getFileProfile(clientCode, otro))?.mapping || null, headers);
    if (mapping && Object.values(mapping).every(v => !v || typeof v !== 'string' || esOmitido(v) || headers.includes(v))) return mapping;
  }
  return null;
}

/** Guarda las columnas confirmadas y les avisa a los formularios abiertos del mismo reporte, que esperan lo mismo. */
async function confirmarColumnas(container, clientCode, fileType, mapping) {
  await saveFileProfile(clientCode, fileType, mapping);
  document.dispatchEvent(new CustomEvent('columnas-confirmadas', { detail: { container, clientCode, fileType } }));
}

/**
 * Mientras este formulario espera respuesta, si las mismas columnas se confirman en otro casillero (dos controles
 * que usan el mismo archivo, o el mes actual y el anterior), se vuelve a mirar qué falta. Uno que alguien ya empezó
 * a contestar no se toca.
 */
function siSeConfirmanEnOtro(container, { clientCode, fileType }, volverAMirar) {
  const form = container.querySelector('#js-mapping-form');
  let tocado = false;
  const tocar = () => { tocado = true; };
  form.addEventListener('change', tocar);
  form.querySelectorAll('[data-fu-omit]').forEach(b => b.addEventListener('click', tocar));
  const oir = ({ detail }) => {
    if (!form.isConnected) { document.removeEventListener('columnas-confirmadas', oir); return; }
    if (tocado || detail.container === container || detail.clientCode !== clientCode) return;
    if (detail.fileType !== fileType && !mismoReporteQue(fileType).includes(detail.fileType)) return;
    document.removeEventListener('columnas-confirmadas', oir);
    volverAMirar();
  };
  document.addEventListener('columnas-confirmadas', oir);
  // Una corrección también llega acá: la columna equivocada puede venir heredada y no estar entre lo que se pregunta.
  const corregir = ({ detail }) => {
    if (!form.isConnected) { document.removeEventListener('columnas-corregidas', corregir); return; }
    if (detail.clientCode !== clientCode || (detail.fileType !== fileType && !mismoReporteQue(fileType).includes(detail.fileType))) return;
    if (!tocado) { oir({ detail }); return; }
    const selectores = [...form.querySelectorAll('select[name]')];
    const r = correccionPara(detail, Object.fromEntries(selectores.map(s => [s.name, s.value])), [...(selectores[0]?.options || [])].map(o => o.value));
    for (const s of selectores) if (r.mapping && !esOmitido(r.mapping[s.name])) s.value = r.mapping[s.name] || '';
    if (r.mapping || r.noTrae.length) showToast('Se corrigió una columna en otro archivo del mismo reporte: revisá las de éste antes de confirmar.', 'warning');
  };
  document.addEventListener('columnas-corregidas', corregir);
}

/**
 * Corregir una columna en un archivo ya cargado, visto desde otro casillero con el mismo reporte: el mapeo que le queda a
 * éste. Cambia sólo lo que usaba la misma columna equivocada; `noTrae` son las nuevas que este archivo no tiene.
 *
 * @returns {{ mapping: object|null, noTrae: string[] }} `mapping` es `null` si no hay nada que cambiar
 */
export function correccionPara({ antes, ahora }, mapping, headers) {
  if (!mapping) return { mapping: null, noTrae: [] };
  const igual = (a, b) => (a || '') === (b || '');
  const tocan = [...new Set([...Object.keys(antes || {}), ...Object.keys(ahora || {})])]
    .filter(k => !igual(antes?.[k], ahora?.[k]) && igual(mapping?.[k], antes?.[k]));
  const esta = (v) => !v || esOmitido(v) || headers.includes(v);
  const cambian = tocan.filter(k => esta(ahora?.[k]));
  const nuevo = { ...mapping };
  for (const k of cambian) { if (ahora?.[k]) nuevo[k] = ahora[k]; else delete nuevo[k]; }
  return { mapping: cambian.length ? nuevo : null, noTrae: tocan.filter(k => !cambian.includes(k)).map(k => ahora[k]) };
}

// Las correcciones de esta sesión, y cuántas había cuando se leyó cada archivo: el de un control que estaba destildado
// no las oyó, y las toma al volver a la pantalla.
const correcciones = [];
const correccionesVistas = new WeakMap();
/** Un archivo que vuelve con su corrida queda con las columnas que usó: lo que se corrigió después no le toca (D-184). */
export const darCorreccionesPorVistas = (data) => { if (data) correccionesVistas.set(data, correcciones.length); };
const avisarCorreccion = (detail) => {
  const { clientCode, fileType, antes, ahora } = detail;
  correcciones.push({ clientCode, fileType, antes, ahora });
  document.dispatchEvent(new CustomEvent('columnas-corregidas', { detail }));
};

/** Un archivo ya cargado que sigue las correcciones que se hacen en otro casillero del mismo reporte. */
function seguirCorrecciones(container, { clientCode, fileType, fileName, sigue, mapping, headers, aplicar }) {
  const meToca = (d) => d.clientCode === clientCode && (d.fileType === fileType || mismoReporteQue(fileType).includes(d.fileType));
  const seguir = async (nuevas) => {
    let corregido = null;
    const noTrae = [];
    for (const c of nuevas) {
      const r = correccionPara(c, corregido || mapping(), headers());
      corregido = r.mapping || corregido;
      noTrae.push(...r.noTrae);
    }
    if (noTrae.length) showToast(`«${fileName()}» no trae la columna «${noTrae[0]}»: fijate qué columnas usa.`, 'warning');
    if (!corregido) return;
    try {
      if (nuevas.some(c => c.fileType !== fileType) && await getFileProfile(clientCode, fileType)) await saveFileProfile(clientCode, fileType, corregido);
      aplicar(corregido);
      showToast(`También corregí la columna en «${fileName()}», que usaba la misma.`, 'info');
    } catch (err) {
      showToast(`«${fileName()}» sigue con las columnas de antes. ${mensajeError(err)}`, 'danger');
    }
  };
  const oir = async ({ detail }) => {
    if (!sigue()) { document.removeEventListener('columnas-corregidas', oir); return; }
    if (detail.container !== container && meToca(detail)) await seguir([detail]);
  };
  document.addEventListener('columnas-corregidas', oir);
  /** Las que se hicieron mientras este archivo no estaba en pantalla. Después de que el paso termine de dibujarse: puede redibujarlo. */
  return (data) => queueMicrotask(() => {
    if (!sigue()) return;
    const perdidas = correcciones.slice(correccionesVistas.get(data) ?? correcciones.length).filter(meToca);
    correccionesVistas.set(data, correcciones.length);
    if (perdidas.length) seguir(perdidas);
  });
}

/**
 * El perfil guardado con cada columna escrita como la trae ESTE archivo: los lectores recortan los espacios
 * de los bordes de los títulos, y una columna guardada antes con el espacio ("SUELDO ") es la misma. Lo que
 * no está en el archivo queda igual: lo resuelve `resolveInitialMapping`.
 */
export function alignSavedMapping(savedMapping, headers) {
  if (!savedMapping) return null;
  return Object.fromEntries(Object.entries(savedMapping).map(([k, v]) => {
    if (typeof v !== 'string' || !v || esOmitido(v) || headers.includes(v)) return [k, v];
    return [k, headers.find(h => String(h).trim() === v.trim()) ?? v];
  }));
}

/**
 * Con qué columnas arranca el formulario de mapeo: el perfil guardado del
 * cliente para este tipo, o si no hay, lo que proponga la auto-detección. Lo
 * comparten la carga de un archivo y la casilla multi-archivo (D-109).
 *
 * Una columna guardada que este archivo no trae (el sistema le cambió el nombre)
 * cuenta como sin asignar: se vuelve a detectar y, si no aparece, el campo dice
 * cuál era. Si no, quedaba vacía con la marca "↺ sesión anterior" y ese concepto
 * se dejaba de comparar sin que nadie lo notara.
 *
 * @returns {Promise<{ savedMapping: object|null, autoDetected: boolean, omitCandidates: object|null,
 *   autoKeys: string[], missingColumns: Object<string, string>, aparecidas: Object<string, string> }>} `autoKeys` son
 *   los campos que completó la detección sobre un perfil guardado; `missingColumns`, la columna guardada que ya no
 *   está, por campo; `aparecidas`, la que este archivo trae para un campo que se había dejado vacío.
 * Exportada para `tests/staleTabConfig.test.js`.
 */
export async function resolveInitialMapping(clientCode, fileType, headers, autoDetect) {
  const savedProfile = await getFileProfile(clientCode, fileType);
  let savedMapping  = alignSavedMapping(savedProfile?.mapping || null, headers)
    || await perfilDelMismoReporte(clientCode, fileType, headers);
  let autoDetected  = false;

  // Auto-detección: si no hay perfil guardado y se pasó una función de detección, intentar
  if (!savedMapping && autoDetect) {
    const detected = autoDetect(headers);
    if (detected) {
      savedMapping  = detected;
      autoDetected  = true;
    }
  }

  const missingColumns = {};
  const autoKeys = [];
  if (savedMapping && !autoDetected) {
    savedMapping = { ...savedMapping };
    for (const [key, col] of Object.entries(savedMapping)) {
      if (typeof col !== 'string' || !col || esOmitido(col) || headers.includes(col)) continue;
      missingColumns[key] = col;
      delete savedMapping[key];
    }
    // Se completa lo que ya no está y, además, un campo `detectIfMissing` que el
    // perfil guardado no tiene: el perfil es anterior a la columna. Una columna que
    // ya usa otro campo no se propone de nuevo.
    const aCompletar = new Set([...Object.keys(missingColumns),
      ...fieldsFor(fileType).filter(f => f.detectIfMissing && !savedMapping[f.key]).map(f => f.key)]);
    const detected = (aCompletar.size > 0 && autoDetect && autoDetect(headers)) || {};
    for (const key of aCompletar) {
      if (!headers.includes(detected[key]) || Object.values(savedMapping).includes(detected[key])) continue;
      savedMapping[key] = detected[key];
      autoKeys.push(key);
    }
  }

  // La auto-detección nunca pisa un ⊘ del perfil guardado (misma regla que
  // `shouldAutoFillTabValue` en el wizard: la omisión es una decisión del
  // analista, no un artefacto de una carga anterior). Pero si ESTE archivo
  // trae una columna que matchea una clave declarada ausente —el cliente
  // pudo haber empezado a liquidar ese concepto—, se avisa junto al campo
  // para que el analista destilde el ⊘ si corresponde. Decisión de Willy,
  // 2026-08-13 (specs/obligatoria-gate-carga-archivo.md).
  let omitCandidates = null;
  if (savedMapping && autoDetect && Object.values(savedMapping).some(esOmitido)) {
    const detected = autoDetect(headers);
    if (detected) {
      omitCandidates = Object.fromEntries(
        Object.entries(savedMapping)
          .filter(([k, v]) => esOmitido(v) && detected[k])
          .map(([k]) => [k, detected[k]])
      );
    }
  }

  const aparecidas = {};
  if (savedMapping && !autoDetected && autoDetect) {
    const usadas = Object.values(savedMapping);
    for (const [key, col] of Object.entries(autoDetect(headers) || {})) {
      if (!savedMapping[key] && !missingColumns[key] && headers.includes(col) && !usadas.includes(col)) aparecidas[key] = col;
    }
  }

  return { savedMapping, autoDetected, omitCandidates, autoKeys, missingColumns, aparecidas };
}

// ── Casilla multi-archivo (`flow: 'multi'`) ──────────────────────────────────
//
// A diferencia del resto de los archivos (un archivo por slot), hay casillas que
// admiten varios Excel del mismo formato en una sola corrida: la Contabilidad
// Desglosada (varios meses juntos, D-018) y el Reporte de Rendimiento de
// Rendimiento vs Asiento (el mismo mes partido por empresa o convenio, D-109).
// Cada archivo se parsea por separado y las filas se juntan (`mergeFor` de la
// ficha); se avisa sin bloquear si dos archivos distintos comparten filas
// idénticas, señal de una carga duplicada por error.
//
// Si el tipo tiene columnas que mapear, el formulario del Paso 2 se muestra una
// sola vez, con el primer archivo, y ese mapeo vale para todos. Por eso un
// archivo con otras columnas no se suma: se rechaza con un aviso que dice cuál
// y qué se esperaba. Con el mapeo de otro formato la columna elegida podría no
// existir, o ser otra, y el importe saldría vacío o cambiado sin que nadie lo
// note.
//
// Lo que recibe el wizard tiene la misma forma que un archivo único
// (`parsedRows`, `parseMetadata`, `mapping`, `fileName`): el resto del pipeline
// no sabe que hubo más de uno. Sumar lo que corresponda es trabajo del control.

function initMultiUpload(container, { clientCode, fileType, existingData, onComplete, autoDetect, dudosas = null, required, asistido = false }) {
  const needsMapping = fieldsFor(fileType).length > 0 && !isFixedFormat(fileType);
  const copy  = multiCopyFor(fileType);
  const merge = mergeFor(fileType) || mergeParsedFiles;

  let entries    = existingData?.entries ? [...existingData.entries] : [];
  let mapping    = existingData?.mapping || null;
  let refHeaders = existingData?.headers || null;
  let refPreview = existingData?.preview || null;
  // Archivos que no se sumaron por traer otras columnas. Se muestran hasta la
  // próxima carga o quita: es la respuesta a lo que el analista acaba de hacer.
  // Viajan en `data` porque el wizard vuelve a montar la casilla al recibir un
  // archivo (`rerenderOnLoad`), y sin eso el aviso se borraría al instante.
  let rejected   = existingData?.rejected ? [...existingData.rejected] : [];
  // Leídos y esperando que se confirmen las columnas. Los que llegan con el formulario abierto se suman acá.
  let enEspera     = [];
  let preguntando  = false;

  const refFileName = () => entries[0]?.fileName || '';
  // En el casillero y no en un aviso que se va solo: el control correría sin ese archivo y no quedaría dicho.
  const noSeLeyo = (file, err) => rejected.push({ fileName: file.name, motivo: mensajeError(err) });
  /** Lee el archivo, o lo deja afuera y dicho si lo armó la propia app. */
  const abrir = async (file) => {
    const arrayBuffer = await readFileAsArrayBuffer(file);
    const deLaApp = loArmoLaApp(fileType, file.name, arrayBuffer);
    if (!deLaApp || usarIgual.has(file)) return { arrayBuffer, deLaApp };
    rejected.push({ fileName: file.name, file, deLaApp });
    return null;
  };

  const commit = (newEntries) => {
    entries = newEntries;
    if (entries.length === 0) {
      // Sin archivos, el próximo que entre vuelve a ser "el primero": define las
      // columnas y pasa por el formulario de mapeo (con el perfil guardado).
      mapping = null; refHeaders = null; refPreview = null;
      render(null);
      onComplete(null);
      return;
    }
    const merged = merge(entries);
    // El nombre sin la sigla del reporte no frena la carga de varios (sería un
    // diálogo por archivo), pero se avisa en la casilla y en la corrida, como
    // en la carga de uno solo (D-036). CONTA nunca lo tuvo y sigue sin tenerlo.
    const sinSigla = needsMapping || copy.avisaNombre
      ? entries.filter(e => !nameMatchesSiglas(e.fileName, siglasFor(fileType))).map(e => e.fileName)
      : [];
    const data = {
      parsedRows:    merged.parsedRows,
      parseMetadata: merged.parseMetadata,
      mapping:       needsMapping ? mapping : {},
      fileType,
      fileName: entries.length === 1
        ? entries[0].fileName
        : `${entries.length} archivos · ${merged.parseMetadata.totalRows} filas`,
      entries,
      rejected,
      siglaMismatch: sinSigla.length > 0,
      sinSigla,
      deLaApp: entries.find(e => e.deLaApp)?.deLaApp || null,
      ...(needsMapping ? { headers: refHeaders, preview: refPreview, clientCode } : {}),
    };
    correccionesVistas.set(data, correcciones.length);
    render(data);
    onComplete(data);
  };

  const parseEntry = (file, { arrayBuffer, deLaApp }, map) => {
    const { parsedRows, parseMetadata } = parseFor(fileType, arrayBuffer, map);
    return needsMapping
      ? { fileName: file.name, parsedRows, parseMetadata, deLaApp, arrayBuffer }
      : { fileName: file.name, parsedRows, parseMetadata, deLaApp };
  };

  // De a una tanda por vez: dos que llegan juntas compartirían las columnas de referencia y se pisarían.
  let cola = Promise.resolve();
  let sinTerminar = 0;   // tandas que faltan leer: mientras haya, el casillero no se da por cargado
  const addFiles = (fileList, { reemplaza = [] } = {}) => {
    if (enPantalla(container) !== container) { entregarArchivos(container, [...fileList], { reemplaza }); return; }
    const files = [...fileList].filter(f => {
      if (!isAcceptedFile(fileType, f)) {
        showToast(`"${f.name}" no es ${fileFormatFor(fileType).noun}. Se lo ignoró.`, 'warning');
        return false;
      }
      return true;
    });
    if (files.length === 0) return;
    const quedan = entries.filter(e => !reemplaza.includes(e.fileName));
    if (quedan.length < entries.length) {
      // Sacar puede redibujar el paso: los nuevos van al casillero que quede en pantalla.
      rejected = [];
      commit(quedan);
      entregarArchivos(container, files);
      return;
    }
    if (!preguntando) renderLoadingProgress(container, 'parsing');
    // Los avisos de la carga anterior se van; los de una tanda que llegó pegada a ésta, no.
    if (!preguntando && !sinTerminar) rejected = rejected.filter(r => files.some(f => usarIgual.has(f)) && !files.includes(r.file));
    sinTerminar++;
    cola = cola.then(() => leer(files)).catch(err => () => {
      preguntando = false; enEspera = [];
      files.filter(f => !rejected.some(r => r.fileName === f.name)).forEach(f => noSeLeyo(f, err));
      commit(entries);
    }).then(cerrar => { sinTerminar--; return cerrar?.(); });
  };

  /** Lee una tanda y devuelve cómo se cierra: sumar lo leído, preguntar las columnas o dejar todo como estaba. */
  const leer = async (files) => {
    if (!needsMapping) {
      const newEntries = [];
      for (const file of files) {
        try {
          const abierto = await abrir(file);
          if (abierto) newEntries.push(parseEntry(file, abierto));
        } catch (err) {
          noSeLeyo(file, err);
        }
      }
      return () => commit([...entries, ...newEntries]);
    }

    // Con mapeo: se leen los encabezados de cada archivo y se comparan contra
    // los del primero (el ya cargado, o el primero de esta tanda).
    const accepted = [];
    let pendingRefName = refFileName() || enEspera[0]?.file.name || '';
    for (const file of files) {
      let abierto, headers, preview;
      try {
        abierto = await abrir(file);
        if (!abierto) continue;
        ({ headers, preview } = leerEncabezados(fileType, abierto.arrayBuffer));
      } catch (err) {
        noSeLeyo(file, err);
        continue;
      }
      if (!refHeaders) {
        refHeaders = headers; refPreview = preview; pendingRefName = file.name;
      } else {
        const diff = headersMismatch(refHeaders, headers);
        if (diff) {
          rejected.push({ fileName: file.name, refName: pendingRefName, ...diff });
          continue;
        }
      }
      accepted.push({ file, abierto, headers, preview });
    }

    // Con el formulario abierto no se toca la pantalla: borraría lo que el analista ya contestó.
    if (preguntando) {
      enEspera.push(...accepted);
      if (accepted.length) showToast(`${accepted.map(a => `"${a.file.name}"`).join(', ')}: se ${accepted.length === 1 ? 'suma' : 'suman'} cuando confirmes las columnas.`, 'info');
      if (rejected.length) mostrarRechazados();
      return;
    }
    enEspera = accepted;
    // Si mientras se leían se quitó el que marcaba las columnas, las marca el primero de éstos.
    if (!refHeaders && accepted.length) ({ headers: refHeaders, preview: refPreview } = accepted[0]);

    const parseAll = (map) => {
      const newEntries = [];
      for (const { file, abierto } of enEspera) {
        try {
          newEntries.push(parseEntry(file, abierto, map));
        } catch (err) {
          noSeLeyo(file, err);
        }
      }
      return newEntries;
    };

    if (mapping) {
      const newEntries = parseAll(mapping);
      return () => commit([...entries, ...newEntries]);
    }
    if (enEspera.length === 0) {
      // Ninguno se pudo leer: la casilla vuelve a quedar vacía.
      return () => { refHeaders = null; refPreview = null; commit(entries); };
    }

    // Primera carga: el formulario de columnas, una vez, con el primer archivo.
    let initial, preguntar;
    const mirarColumnas = async () => {
      initial = await resolveInitialMapping(clientCode, fileType, refHeaders, autoDetect);
      preguntar = asistido
        ? columnasPorResolver({ fileType, fields: fieldsFor(fileType), headers: refHeaders, preview: refPreview, mapping: initial.savedMapping, ...initial, dudosas: dudosas?.(refHeaders, initial.savedMapping) })
        : null;
    };
    await mirarColumnas();
    const procesar = async (map, { confirmado }) => {
      preguntando = false;
      renderLoadingProgress(container, 'parsing');
      const newEntries = parseAll(map);
      enEspera = [];
      if (newEntries.length === 0) {
        refHeaders = null; refPreview = null;
        render(null);
        return;
      }
      mapping = map;
      if (confirmado) await confirmarColumnas(container, clientCode, fileType, map).catch(() => {});
      commit([...entries, ...newEntries]);
    };
    const seguir = () => {
      if (preguntar && !preguntar.size) return procesar(mapeoResuelto(fileType, initial.savedMapping), { confirmado: false });
      preguntando = true;
      showMultiMappingForm({
        ...initial, preguntar,
        fileName: enEspera.length === 1 ? enEspera[0].file.name : `${enEspera[0].file.name} (y ${enEspera.length - 1} más)`,
        onConfirm: (map) => procesar(map, { confirmado: true }),
        onCancel: () => {
          refHeaders = null; refPreview = null; rejected = []; enEspera = []; preguntando = false;
          render(null);
        },
      });
      if (preguntar) siSeConfirmanEnOtro(container, { clientCode, fileType }, async () => {
        await mirarColumnas().catch(() => {});
        await seguir();
      });
      return undefined;
    };
    return seguir;
  };

  // El formulario de mapeo de siempre, con los rechazos arriba: si en la misma
  // tanda vino un archivo de otro formato, el analista lo tiene que ver antes
  // de confirmar las columnas.
  function showMultiMappingForm(form) {
    renderMappingForm(container, { headers: refHeaders, preview: refPreview, fileType, ...form });
    if (rejected.length) mostrarRechazados();
  }

  function mostrarRechazados() {
    container.querySelector('[data-multi-rechazados]')?.remove();
    container.insertAdjacentHTML('afterbegin', `<div data-multi-rechazados>${rejectedHtml()}</div>`);
    escucharUsarIgual(container.querySelector('[data-multi-rechazados]'), rejected, addFiles);
  }

  // Cambiar las columnas con archivos ya cargados: se vuelven a leer todos con
  // el mapeo nuevo (el mismo para todos, como al cargarlos).
  const remap = () => {
    rejected = [];
    showMultiMappingForm({
      savedMapping: mapping, autoDetected: false, omitCandidates: null,
      fileName: entries.length === 1 ? entries[0].fileName : `${entries.length} archivos`,
      onConfirm: async (map) => {
        renderLoadingProgress(container, 'parsing');
        try {
          const reparsed = entries.map(e => {
            const { parsedRows, parseMetadata } = parseFor(fileType, e.arrayBuffer, map);
            return { ...e, parsedRows, parseMetadata };
          });
          const antes = mapping;
          mapping = map;
          await saveFileProfile(clientCode, fileType, map).catch(() => {});
          commit(reparsed);
          avisarCorreccion({ container, clientCode, fileType, antes, ahora: map });
        } catch (err) {
          renderError(container, `No se pudo procesar el archivo. ${mensajeError(err)}`, remap);
        }
      },
      onCancel: () => render(currentData),
    });
  };

  const ponerAlDia = needsMapping && seguirCorrecciones(container, {
    clientCode, fileType, sigue: () => container.isConnected && enPantalla(container) === container,
    fileName: () => (entries.length === 1 ? entries[0].fileName : fileTypeLabel(fileType)), mapping: () => (entries.length ? mapping : null), headers: () => refHeaders || [],
    aplicar: (nuevo) => {
      const releidos = entries.map(e => ({ ...e, ...parseFor(fileType, e.arrayBuffer, nuevo) }));
      mapping = nuevo;
      commit(releidos);
    },
  });

  // Una columna sin título se llama `__EMPTY` por dentro; al analista se le
  // dice lo que ve en el Excel.
  const colName = h => (!h ? '(no hay columna)' : /^__EMPTY(_\d+)?$/.test(h) ? '(sin título)' : h);

  function rejectedHtml() {
    return rejected.map(r => `
      <div class="alert alert--danger" data-multi-rejected style="margin-bottom:var(--sp-2);padding:var(--sp-2) var(--sp-3);font-size:var(--text-sm);">
        <div>✕ ${r.deLaApp ? deLaAppHtml(r) : `<strong>${escHtml(r.fileName)}</strong> no se sumó: ${r.motivo ? `no se pudo leer. ${escHtml(r.motivo)}` : `sus columnas no son las mismas que las de
        <strong>${escHtml(r.refName)}</strong>. En la columna ${r.position} se esperaba
        «${escHtml(colName(r.expected))}» y vino «${escHtml(colName(r.found))}».
        Todos los archivos de esta casilla tienen que traer las mismas columnas, en el mismo orden.`}`}</div>
      </div>
    `).join('');
  }

  let currentData = existingData;

  // El casillero es el mismo `.dropzone` que el resto de los archivos del
  // Paso 2 (pantalla 9 del rediseño): vacío es una zona de drop igual a la de al
  // lado, y cargado es la caja verde con el chip "N archivos", los nombres en
  // mono y "+ Sumar" para agregarle otro. Cada nombre lleva su ✕, porque sumar
  // de más —el mismo archivo dos veces— es el error que este flujo tiene que
  // dejar deshacer.
  function render(data) {
    currentData = data;
    // Vacío pero con algo para decir: el redibujo del paso no se lo puede llevar.
    marcar(container, sinTerminar ? 'leyendo' : entries.length ? 'cargado' : rejected.length ? 'error' : 'vacio');
    receptores.set(container, addFiles);
    const dupWarningsHtml = (data?.parseMetadata?.duplicates || []).map(d => `
      <div class="alert alert--warning" style="margin-top:var(--sp-2);padding:var(--sp-2) var(--sp-3);font-size:var(--text-sm);">
        <div>⚠ <strong>${escHtml(d.fileName)}</strong> tiene ${d.count} fila(s) idénticas a otro archivo ya cargado
        — ${escHtml(copy.dupHint)}</div>
      </div>
    `).join('');
    const sinSiglaHtml = (data?.sinSigla || []).map(name => `
      <div class="alert alert--warning" data-multi-sinsigla style="margin-top:var(--sp-2);padding:var(--sp-2) var(--sp-3);font-size:var(--text-sm);">
        <div>⚠ El nombre de <strong>${escHtml(name)}</strong> no dice ${escHtml(siglasFor(fileType).join(' ni '))}
        — revisá que sea el ${escHtml(dropLabelFor(fileType))} y no otro reporte.</div>
      </div>
    `).join('');
    const rejectedBlock = rejected.length
      ? `<div style="margin-top:var(--sp-2);">${rejectedHtml()}</div>` : '';

    const label = dropLabelFor(fileType);
    const tag   = required === true ? 'OBLIGATORIO' : required === false ? 'OPCIONAL' : '';
    const tagCls = required === false ? ' dropzone__tag--optional' : '';
    const buscar = copy.article === 'la' ? 'buscarla' : 'buscarlo';

    if (entries.length === 0) {
      container.innerHTML = `
        <div class="dropzone dropzone--empty" id="js-multi-drop" role="button" tabindex="0"
             aria-label="Cargar ${escHtml(label)}">
          <span class="dropzone__icon" aria-hidden="true">${icon('subir')}</span>
          <div class="dropzone__body">
            ${asistido
              ? `<div class="dropzone__title">${escHtml(tituloDe(label))}</div><div class="dropzone__hint">${escHtml(copy.hint)}</div>`
              : `<div class="dropzone__title">Arrastrá ${escHtml(copy.article)} ${escHtml(label)}${escHtml(dropHintFor(fileType))}</div>
            <div class="dropzone__hint">o hacé clic para ${buscar} — .xlsx. ${escHtml(copy.hint)}</div>`}
          </div>
          ${asistido ? faltaHtml(required) : `<span class="dropzone__tag${tagCls}" ${tag ? '' : 'hidden'}>${escHtml(tag)}</span>`}
          <input type="file" accept="${escHtml(fileFormatFor(fileType).accept)},.zip" multiple style="display:none" id="js-multi-file-input">
        </div>
        ${rejectedBlock}
      `;
    } else {
      const descartadas = entries.reduce((n, e) => n + (e.parseMetadata?.descartadasSinCC ?? 0), 0);
      const filas = data?.parseMetadata?.totalRows ?? 0;
      const archivosHtml = entries.map((e, i) => `
        <span class="dropzone__fileitem">
          <span class="dropzone__file">${escHtml(e.fileName)}</span>
          <button type="button" class="dropzone__fileitem-x" data-multi-remove="${i}"
            title="Quitar ${escHtml(e.fileName)}" aria-label="Quitar ${escHtml(e.fileName)}">✕</button>
        </span>
      `).join('<span class="dropzone__sep" aria-hidden="true">·</span>');

      container.innerHTML = `
        <div class="dropzone dropzone--loaded">
          <span class="dropzone__icon" aria-hidden="true">✓</span>
          <div class="dropzone__body">
            <div class="dropzone__title">
              ${escHtml(fileTypeLabel(fileType))}
              <span class="dropzone__count">${entries.length} archivo${entries.length !== 1 ? 's' : ''}</span>
            </div>
            <div class="dropzone__meta dropzone__files">
              ${archivosHtml}
            </div>
            <div class="dropzone__meta">
              <span>${escHtml(copy.rowsLabel(filas, data?.parseMetadata))}</span>
              ${descartadas > 0
                ? `<span>·</span><span class="dropzone__warnchip">${descartadas} sin CC descartadas</span>`
                : ''}
            </div>
            <div class="dropzone__note">
              ${sinTerminar ? '<strong data-multi-leyendo>Todavía se está leyendo otro archivo…</strong> ' : ''}${escHtml(copy.note)}
            </div>
          </div>
          <div class="dropzone__actions">
            <button type="button" class="btn btn--secondary btn--sm" id="js-multi-drop">+ Sumar</button>
            ${needsMapping && entries.every(e => e.arrayBuffer)
              ? '<button type="button" class="btn btn--ghost btn--sm" id="js-multi-remap">Cambiar columnas</button>'
              : ''}
          </div>
          <input type="file" accept="${escHtml(fileFormatFor(fileType).accept)},.zip" multiple style="display:none" id="js-multi-file-input">
        </div>
        ${rejectedBlock}
        ${sinSiglaHtml}
        ${dupWarningsHtml}
        ${parserWarningsHtml(data?.parseMetadata?.warnings)}
      `;
    }

    const dropZone  = container.querySelector('#js-multi-drop');
    const fileInput = container.querySelector('#js-multi-file-input');

    dropZone.addEventListener('click', () => fileInput.click());
    // Con archivos cargados el disparador es el botón "+ Sumar", que ya hace
    // click con Enter y Espacio solo: agregarle el handler abriría el
    // explorador dos veces.
    if (dropZone.tagName !== 'BUTTON') {
      dropZone.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); }
      });
    }
    fileInput.addEventListener('change', (e) => {
      conZipsAbiertos(e.target.files, addFiles);
      fileInput.value = '';
    });
    container.querySelector('#js-multi-remap')?.addEventListener('click', remap);
    escucharUsarIgual(container, rejected, addFiles);

    // Soltar archivos vale en todo el casillero, no sólo sobre el botón: con
    // archivos ya cargados, "+ Sumar" es un botón chico y el gesto natural es
    // arrastrar el archivo nuevo encima de la caja verde.
    const zonaDrop = container.querySelector('.dropzone');
    zonaDrop.addEventListener('dragover', (e) => {
      e.preventDefault();
      zonaDrop.classList.add('dropzone--dragover');
    });
    zonaDrop.addEventListener('dragleave', (e) => {
      if (!zonaDrop.contains(e.relatedTarget)) zonaDrop.classList.remove('dropzone--dragover');
    });
    zonaDrop.addEventListener('drop', (e) => {
      e.preventDefault();
      zonaDrop.classList.remove('dropzone--dragover');
      conZipsAbiertos(e.dataTransfer.files, addFiles);
    });

    container.querySelectorAll('[data-multi-remove]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        // El ✕ vive adentro del casillero, que abre el selector de archivos al
        // clickearse: sin esto, quitar un archivo abriría el explorador.
        e.stopPropagation();
        rejected = [];
        const idx = Number(btn.dataset.multiRemove);
        commit(entries.filter((_, j) => j !== idx));
      });
    });
  }

  render(existingData);
  if (entries.length > 0) onComplete(existingData);
  if (entries.length > 0 && ponerAlDia) ponerAlDia(existingData);
}

// ── Carga múltiple de Acumuladores (Axton) ────────────────────────────────────
//
// El control Acumuladores Ganancias necesita un crudo `repacumuladores` por
// cada mes de la ventana del SAC teórico (RG 4030: 2 meses · RG 4003: hasta 8).
// Mismo flujo que initMultiUpload (N archivos del mismo tipo, sin mapping),
// con una diferencia: cada archivo lleva un período propio ('YYYY-MM'), inferido
// de la fecha de generación en el nombre del archivo y editable a mano (la fecha
// de generación no siempre cae en el mes de los datos — ver
// specs/control-acumuladores-ganancias.md). Las filas se concatenan tageadas con
// `_period`/`_fileName`/`_fileIndex`; acumuladoresGanancias.js las agrupa por período.
// Va un crudo por mes: dos del mismo mes sumarían los importes dos veces, así que la
// lista los marca y el control frena, salvo que el analista diga que son de empresas
// distintas (`otraEmpresa` en el archivo, `_otraEmpresa` en sus filas).
function initAcumuladoresMultiUpload(container, { fileType, existingData, onComplete }) {
  let entries = existingData?.entries ? [...existingData.entries] : [];
  // Los que no se pudieron leer quedan dichos en el casillero hasta la próxima carga: falta ese mes.
  let noLeidos = existingData?.noLeidos ? [...existingData.noLeidos] : [];

  let sinTerminar = 0;   // tandas que faltan leer: mientras haya, el casillero no se da por cargado
  const commit = (newEntries) => {
    entries = newEntries;
    if (entries.length === 0) { render(null); onComplete(null); return; }
    const parsedRows = entries.flatMap((e, i) => e.parsedRows.map(r => ({
      ...r, _period: e.period || null, _fileName: e.fileName, _fileIndex: i, ...(e.otraEmpresa ? { _otraEmpresa: true } : {}),
    })));
    const warnings = entries.flatMap(e =>
      (e.parseMetadata?.warnings || []).map(w => (entries.length > 1 ? `${e.fileName}: ${w}` : w)));
    const data = {
      parsedRows,
      parseMetadata: { totalRows: parsedRows.length, files: entries.length, ...(warnings.length ? { warnings } : {}) },
      mapping:  {},
      fileType,
      fileName: entries.length === 1
        ? entries[0].fileName
        : `${entries.length} archivos · ${parsedRows.length} filas`,
      entries,
      noLeidos,
      deLaApp: entries.find(e => e.deLaApp)?.deLaApp || null,
    };
    render(data);
    onComplete(data);
  };

  const addFiles = async (fileList) => {
    if (enPantalla(container) !== container) { entregarArchivos(container, [...fileList]); return; }
    const files = [...fileList].filter(f => {
      if (!isAcceptedFile(fileType, f)) {
        showToast(`"${f.name}" no es ${fileFormatFor(fileType).noun}. Se lo ignoró.`, 'warning');
        return false;
      }
      return true;
    });
    if (files.length === 0) return;

    renderLoadingProgress(container, 'parsing');
    if (!sinTerminar) noLeidos = noLeidos.filter(r => files.some(f => usarIgual.has(f)) && !files.includes(r.file));
    sinTerminar++;
    const newEntries = [];
    for (const file of files) {
      try {
        const arrayBuffer = await readFileAsArrayBuffer(file);
        const deLaApp = loArmoLaApp(fileType, file.name, arrayBuffer);
        if (deLaApp && !usarIgual.has(file)) { noLeidos.push({ fileName: file.name, file, deLaApp }); continue; }
        const { parsedRows, parseMetadata } = parseFor(fileType, arrayBuffer);
        newEntries.push({ fileName: file.name, deLaApp, period: inferPeriodFromFileName(file.name), parsedRows, parseMetadata });
      } catch (err) {
        noLeidos.push({ fileName: file.name, motivo: mensajeError(err) });
      }
    }
    sinTerminar--;
    commit([...entries, ...withoutRepeatedPeriods(entries, newEntries)]);
  };

  function render(data) {
    marcar(container, sinTerminar ? 'leyendo' : entries.length ? 'cargado' : noLeidos.length ? 'error' : 'vacio');
    receptores.set(container, addFiles);
    const repeats = repeatedPeriods(entries);
    const entriesHtml = entries.map((e, i) => {
      const okEntry = !!e.period && !repeats[i];
      return `
      <div data-acum-entry="${okEntry ? 'ok' : 'warn'}" style="display:flex;align-items:center;flex-wrap:wrap;gap:var(--sp-3);padding:var(--sp-2) var(--sp-3);border:1px solid ${okEntry ? 'var(--color-match-exact)' : 'var(--color-warning)'};background:${okEntry ? 'var(--color-match-exact-bg)' : 'var(--color-warning-bg)'};border-radius:var(--radius-md);font-size:var(--text-sm);">
        <span style="color:${okEntry ? 'var(--color-match-exact)' : 'var(--color-warning)'};font-weight:600;">${okEntry ? '✓' : '⚠'}</span>
        <strong style="flex-shrink:0;">${escHtml(e.fileName)}</strong>
        <span style="color:var(--color-text-muted);">${e.parseMetadata?.totalRows ?? e.parsedRows.length} filas</span>
        <label style="display:flex;align-items:center;gap:var(--sp-2);margin-left:auto;">
          Período
          <input type="month" class="form-input" style="width:auto;padding:2px 8px;" data-acum-period="${i}" value="${e.period || ''}">
        </label>
        <button type="button" class="btn btn--ghost btn--sm" data-acum-remove="${i}">Quitar archivo</button>
        ${repeats[i] ? `<div data-acum-repeat style="flex-basis:100%;">${escHtml(repeats[i])}</div>` : ''}
        ${e.otraEmpresa || repeats[i] === REPEATED_PERIOD ? `
          <label style="flex-basis:100%;display:flex;align-items:center;gap:var(--sp-2);cursor:pointer;">
            <input type="checkbox" class="switch" data-acum-company="${i}" ${e.otraEmpresa ? 'checked' : ''}>
            Es del mismo mes, pero de otra empresa
          </label>` : ''}
      </div>
    `;
    }).join('');

    const pendingCount = entries.filter(e => !e.period).length;
    const warningHtml = pendingCount > 0
      ? `<div class="alert alert--warning" style="margin-top:var(--sp-2);padding:var(--sp-2) var(--sp-3);font-size:var(--text-sm);">
           ⚠ Asigná el período a ${pendingCount} archivo${pendingCount === 1 ? '' : 's'} antes de ejecutar.
         </div>`
      : '';

    container.innerHTML = `
      ${noLeidos.map(r => `<div class="alert alert--danger" data-multi-rejected style="margin-bottom:var(--sp-2);padding:var(--sp-2) var(--sp-3);font-size:var(--text-sm);"><div>✕ ${r.deLaApp ? deLaAppHtml(r) : `<strong>${escHtml(r.fileName)}</strong> no se sumó: no se pudo leer. ${escHtml(r.motivo)}`}</div></div>`).join('')}
      ${entries.length ? `<div style="display:flex;flex-direction:column;gap:var(--sp-2);margin-bottom:var(--sp-2);">${entriesHtml}</div>${warningHtml}${parserWarningsHtml(data?.parseMetadata?.warnings)}` : ''}
      <div class="file-drop" id="js-acum-drop">
        <div class="file-drop__icon">${icon('carpeta')}</div>
        <div class="file-drop__text">
          <strong>${escHtml(dropLabelFor(fileType))}</strong> — arrastrá uno o varios .xlsx${escHtml(dropHintFor(fileType))}, o hacé clic para elegir
          ${entries.length ? ' (se suman a los ya cargados)' : ''}
        </div>
        <input type="file" accept="${escHtml(fileFormatFor(fileType).accept)},.zip" multiple style="display:none" id="js-acum-file-input">
      </div>
    `;

    const dropZone  = container.querySelector('#js-acum-drop');
    const fileInput = container.querySelector('#js-acum-file-input');

    escucharUsarIgual(container, noLeidos, addFiles);
    dropZone.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', (e) => {
      conZipsAbiertos(e.target.files, addFiles);
      fileInput.value = '';
    });
    dropZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropZone.classList.add('file-drop--dragover');
    });
    dropZone.addEventListener('dragleave', () => dropZone.classList.remove('file-drop--dragover'));
    dropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropZone.classList.remove('file-drop--dragover');
      conZipsAbiertos(e.dataTransfer.files, addFiles);
    });

    container.querySelectorAll('[data-acum-remove]').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.acumRemove);
        commit(entries.filter((_, j) => j !== idx));
      });
    });

    container.querySelectorAll('[data-acum-period]').forEach(input => {
      input.addEventListener('change', () => {
        const idx = Number(input.dataset.acumPeriod);
        commit(entries.map((e, j) => j === idx ? { ...e, period: input.value } : e));
      });
    });

    container.querySelectorAll('[data-acum-company]').forEach(input => {
      input.addEventListener('change', () => {
        const idx = Number(input.dataset.acumCompany);
        commit(entries.map((e, j) => j === idx ? { ...e, otraEmpresa: input.checked } : e));
      });
    });
  }

  render(existingData);
  if (entries.length > 0) onComplete(existingData);
}

const REPEATED_PERIOD = 'Hay otro archivo con este mismo período. Va uno solo por mes: con dos, los importes se suman dos veces.';

const sameContent = (a, b) => a.parsedRows.length === b.parsedRows.length
  && JSON.stringify(a.parsedRows) === JSON.stringify(b.parsedRows);

/**
 * Qué hay que decir de cada archivo de la lista: que es el mismo crudo subido dos veces, que
 * repite el período de otro, o nada (`null`). Dos del mismo mes conviven si todos menos uno
 * están declarados como de otra empresa; el mismo archivo, nunca.
 * Exportada para `tests/lecturaComun.test.js`.
 */
export function repeatedPeriods(entries) {
  return entries.map((e, i) => {
    const twin = entries.find((o, j) => j < i && sameContent(o, e));
    if (twin) return `Es el mismo archivo que «${twin.fileName}», subido dos veces. Quitá uno.`;
    if (!e.period || e.otraEmpresa) return null;
    return entries.some((o, j) => j !== i && o.period === e.period && !o.otraEmpresa) ? REPEATED_PERIOD : null;
  });
}

/**
 * Los archivos nuevos, sin el período propuesto si cae en el de otro: el nombre trae el día en
 * que se bajó, y los crudos de varios meses bajados juntos dirían todos el mismo mes.
 * Exportada para `tests/lecturaComun.test.js`.
 */
export function withoutRepeatedPeriods(loaded, added) {
  return added.map((e, i) => (
    e.period && [...loaded, ...added.filter((_, j) => j !== i)].some(o => o.period === e.period) ? { ...e, period: '' } : e));
}

// El nombre trae la fecha de GENERACIÓN del export, no necesariamente el mes de
// los datos ('repacumuladores.20260728.102501' → 2026-07-28) — se usa sólo como
// punto de partida; el analista lo corrige si no corresponde.
function inferPeriodFromFileName(name) {
  const m = String(name).match(/(\d{4})(\d{2})(\d{2})/);
  if (!m) return '';
  const [, y, mo] = m;
  const monthNum = Number(mo);
  if (monthNum < 1 || monthNum > 12) return '';
  return `${y}-${mo}`;
}

// ── Renders internos ──────────────────────────────────────────────────────────

// Un casillero de archivo pasa por cinco estados sin cambiar de tamaño ni de
// lugar (pantalla 4 del rediseño): vacío → arrastrando → procesando → aviso de
// sigla → cargado. Los cinco son la misma caja `.dropzone` con un modificador,
// para que la pantalla no salte mientras se cargan los archivos.

/** «Falta» y el botón de elegirlo, en el renglón de un archivo que todavía no está (D-165). El renglón entero abre el selector. */
const faltaHtml = (required) => `
  ${required ? '<span class="dropzone__tag dropzone__tag--falta" data-dz-tag>Falta</span>' : '<span class="dropzone__tag" data-dz-tag hidden></span>'}
  <span class="btn btn--secondary btn--sm" aria-hidden="true">Elegir archivo</span>`;
const tituloDe = (label) => label.charAt(0).toUpperCase() + label.slice(1);

function renderDropZone(container, fileType, onFile, { required, asistido = false } = {}) {
  marcar(container, 'vacio');
  const label   = dropLabelFor(fileType);
  const hint    = dropHintFor(fileType);
  const tag     = required === true ? 'OBLIGATORIO' : required === false ? 'OPCIONAL' : '';
  const tagCls  = required === false ? ' dropzone__tag--optional' : '';
  const titulo  = asistido ? tituloDe(label) : `Arrastrá el ${label}${hint}`;
  const ayuda   = asistido
    ? `${fileFormatFor(fileType).hint}${hint}`
    : `o hacé clic para buscarlo — ${fileFormatFor(fileType).hint}`;

  container.innerHTML = `
    <div class="dropzone dropzone--empty" id="js-drop-zone" role="button" tabindex="0"
         aria-label="Cargar ${escHtml(label)}">
      <span class="dropzone__icon" aria-hidden="true">${icon('subir')}</span>
      <div class="dropzone__body">
        <div class="dropzone__title" data-dz-title>${escHtml(titulo)}</div>
        <div class="dropzone__hint">${escHtml(ayuda)}</div>
      </div>
      ${asistido ? faltaHtml(required) : `<span class="dropzone__tag${tagCls}" data-dz-tag ${tag ? '' : 'hidden'}>${escHtml(tag)}</span>`}
      <input type="file" accept="${escHtml(fileFormatFor(fileType).accept)},.zip" style="display:none" id="js-file-input">
    </div>
  `;

  const dropZone  = container.querySelector('#js-drop-zone');
  const fileInput = container.querySelector('#js-file-input');
  const tituloEl  = dropZone.querySelector('[data-dz-title]');
  const tagEl     = dropZone.querySelector('[data-dz-tag]');

  // El texto cambia mientras el archivo está en el aire: "Soltá acá" es lo que
  // hay que hacer en ese momento, y "Arrastrá el X" ya no.
  const setDragging = (on) => {
    dropZone.classList.toggle('dropzone--dragover', on);
    tituloEl.textContent = on ? `Soltá acá — ${label}` : titulo;
    tagEl.textContent = on ? 'ARRASTRANDO' : (asistido && required ? 'Falta' : tag);
    tagEl.classList.toggle('dropzone__tag--plain', on);
    tagEl.hidden = on ? false : !tag;
  };

  const tomar = (file) => {
    if (!file) return;
    if (enPantalla(container) !== container) entregarArchivos(container, [file]);
    else handleFile(file, onFile, container, fileType, { required, asistido });
  };
  receptores.set(container, ([file], { elegido }) => {
    if (elegido && isAcceptedFile(fileType, file)) onFile(file, { siglaMismatch: !nameMatchesSiglas(file.name, siglasFor(fileType)) });
    else tomar(file);
  });

  const soltar = (files) => soltarEn(container, files);

  dropZone.addEventListener('click', () => fileInput.click());
  dropZone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); }
  });
  fileInput.addEventListener('change', () => {
    const files = [...fileInput.files];
    fileInput.value = '';   // si no, volver a elegir el mismo archivo ya corregido no hace nada
    if (hayZip(files)) soltar(files); else tomar(files[0]);
  });

  // Drop zone interno: stopPropagation para no duplicar con el handler del container
  dropZone.addEventListener('dragover', (e) => {
    e.preventDefault(); e.stopPropagation();
    setDragging(true);
  });
  dropZone.addEventListener('dragleave', (e) => {
    e.stopPropagation();
    setDragging(false);
  });
  dropZone.addEventListener('drop', (e) => {
    e.preventDefault(); e.stopPropagation();
    setDragging(false);
    soltar(e.dataTransfer.files);
  });

  escucharSoltar(container, { alEntrar: () => setDragging(true), alSalir: () => setDragging(false), alSoltar: soltar });
}

/** Lo que se suelta encima de un casillero. En la lista del Paso 2, si son varios se reparten en vez de quedarse con el primero. */
function soltarEn(container, soltados) {
  conZipsAbiertos(soltados, (files) => {
    const el = enPantalla(container);
    if (el.dataset.hueco && files.length > 1) el.dispatchEvent(new CustomEvent('varios-archivos', { bubbles: true, detail: files }));
    else entregarArchivos(el, [files[0]]);
  });
}

/**
 * Agranda el área de soltar al contenedor completo (captura lo que cae fuera del ícono). El contenedor es el mismo
 * entre un estado y el siguiente: cada uno corta los avisos del anterior. Si no, un archivo entraba varias veces, o el
 * que se soltaba sobre uno cargado seguía el camino del casillero vacío y dejaba el anterior en uso.
 */
function escucharSoltar(container, { alEntrar = () => {}, alSalir = () => {}, alSoltar }) {
  escuchas.get(container)?.abort();
  const escucha = new AbortController();
  escuchas.set(container, escucha);
  const { signal } = escucha;
  container.addEventListener('dragover', (e) => {
    e.preventDefault();
    alEntrar();
  }, { signal });
  container.addEventListener('dragleave', (e) => {
    if (!container.contains(e.relatedTarget)) alSalir();
  }, { signal });
  container.addEventListener('drop', (e) => {
    e.preventDefault();
    alSalir();
    alSoltar(e.dataTransfer.files);
  }, { signal });
}

function handleFile(file, onFile, container, fileType, { required, asistido } = {}) {
  nuevaLectura(container);
  if (!isAcceptedFile(fileType, file)) {
    const formato = fileFormatFor(fileType);
    renderError(container,
      `"${file.name}" no es ${formato.noun}. Elegí ${formato.elegir}.`,
      () => renderDropZone(container, fileType, onFile, { required, asistido }));
    return;
  }

  // El nombre no trae la sigla del reporte: se avisa y se sigue igual si el
  // analista lo dice (D-036). Un archivo raro del cliente no puede dejarlo sin
  // salida, así que "Usarlo igual" es una acción de primer nivel, no un rincón.
  if (!nameMatchesSiglas(file.name, siglasFor(fileType))) {
    renderSiglaWarning(container, file, fileType, {
      onKeep:  () => onFile(file, { siglaMismatch: true }),
      onOther: () => renderDropZone(container, fileType, onFile, { required, asistido }),
    });
    return;
  }

  onFile(file, { siglaMismatch: false });
}

/**
 * "No parece un X" — el aviso de sigla, con sus dos salidas. **Nunca bloquea:**
 * las dos salidas dejan al analista donde quiere estar, y la de seguir adelante
 * deja marcado el archivo para que el aviso se siga viendo después.
 */
function renderSiglaWarning(container, file, fileType, { onKeep, onOther }) {
  marcar(container, 'preguntando');
  container.innerHTML = `
    <div class="dropzone dropzone--warn" data-dz-sigla-warning>
      <span class="dropzone__icon" aria-hidden="true">⚠</span>
      <div class="dropzone__body">
        <div class="dropzone__title">
          No parece un ${escHtml(fileTypeLabel(fileType))} — el nombre no trae la sigla.
        </div>
        <div class="dropzone__file">${escHtml(file.name)}</div>
      </div>
      <div class="dropzone__actions">
        <button type="button" class="btn btn--secondary btn--sm" id="js-sigla-keep">Usarlo igual</button>
        <button type="button" class="btn btn--ghost btn--sm" id="js-sigla-other">Elegir otro</button>
      </div>
    </div>
  `;
  container.querySelector('#js-sigla-keep').addEventListener('click', onKeep);
  container.querySelector('#js-sigla-other').addEventListener('click', onOther);
}

/** El archivo lo armó la propia app: el control compararía contra sí mismo. Se pregunta, no se rechaza. */
function renderDeLaAppWarning(container, file, motivo, { onKeep, onOther }) {
  marcar(container, 'preguntando');
  container.innerHTML = `
    <div class="dropzone dropzone--warn" data-dz-de-la-app>
      <span class="dropzone__icon" aria-hidden="true">⚠</span>
      <div class="dropzone__body">
        <div class="dropzone__title">Este archivo ${escHtml(DE_LA_APP[motivo])}</div>
        <div class="dropzone__file">${escHtml(file.name)}</div>
      </div>
      <div class="dropzone__actions">
        <button type="button" class="btn btn--secondary btn--sm" data-de-la-app-usar>Usarlo igual</button>
        <button type="button" class="btn btn--ghost btn--sm" data-de-la-app-otro>Elegir otro</button>
      </div>
    </div>
  `;
  container.querySelector('[data-de-la-app-usar]').addEventListener('click', onKeep);
  container.querySelector('[data-de-la-app-otro]').addEventListener('click', onOther);
}

/** Lo mismo en un casillero que junta varios: el archivo queda afuera hasta que alguien diga que se usa. */
const deLaAppHtml = (r) => `<strong>${escHtml(r.fileName)}</strong> no se sumó: ${escHtml(DE_LA_APP[r.deLaApp])}
  <button type="button" class="ctrl-link" data-de-la-app-sumar="${escHtml(r.fileName)}">Usarlo igual</button>`;

function escucharUsarIgual(container, afuera, sumar) {
  container.querySelectorAll('[data-de-la-app-sumar]').forEach(btn => btn.addEventListener('click', () => {
    const { file } = afuera.find(r => r.deLaApp && r.fileName === btn.dataset.deLaAppSumar);
    usarIgual.add(file);
    sumar([file]);
  }));
}

/**
 * El casillero mientras se lee el archivo.
 * phase = 'reading'  → barra real con porcentaje
 * phase = 'parsing'  → barra indeterminada animada (el parser no reporta avance,
 *                      y una barra que sube sola sería progreso inventado)
 */
function renderLoadingProgress(container, phase, pct = 0, { fileName = '' } = {}) {
  marcar(container, 'leyendo');
  const indet = phase === 'parsing';
  const label = indet
    ? `Procesando ${fileName || 'el archivo'}…`
    : `Leyendo ${fileName || 'el archivo'}… ${pct}%`;
  container.innerHTML = `
    <div class="dropzone dropzone--loading">
      <span class="spinner spinner--sm" aria-hidden="true"></span>
      <div class="dropzone__body">
        <div class="dropzone__title" id="js-progress-label">${escHtml(label)}</div>
        <div class="dropzone__progress">
          <div class="dropzone__progress-fill ${indet ? 'dropzone__progress-fill--indeterminate' : ''}"
               id="js-progress-fill"
               style="width:${indet ? '40' : pct}%"></div>
        </div>
      </div>
      <span class="dropzone__tag dropzone__tag--plain">PROCESANDO</span>
    </div>
  `;
  // El nombre del archivo que se está leyendo, para que `updateReadingProgress`
  // no tenga que recibirlo otra vez en cada tick del progreso.
  container.querySelector('#js-progress-label').dataset.dzFile = fileName;
}

/** Actualiza el label y el ancho de la barra sin re-renderizar todo el DOM */
function updateReadingProgress(container, pct) {
  const label = container.querySelector('#js-progress-label');
  const fill  = container.querySelector('#js-progress-fill');
  if (label) label.textContent = `Leyendo ${label.dataset.dzFile || 'el archivo'}… ${pct}%`;
  if (fill)  fill.style.width  = `${pct}%`;
}

function renderError(container, msg, onRetry) {
  marcar(container, 'error');
  container.innerHTML = `
    <div class="alert alert--danger" style="margin-bottom:var(--sp-4);">⚠️ ${escHtml(msg)}</div>
    <button class="btn btn--secondary" id="js-retry-btn">← Volver a intentar</button>
  `;
  container.querySelector('#js-retry-btn').addEventListener('click', onRetry);
}

// ── Omisión declarada (⊘) en la carga de archivo ─────────────────────────────
// El gate de OBLIGATORIA está activo en esta pantalla (D-041 punto 4,
// specs/obligatoria-gate-carga-archivo.md): un campo que algún contrato de
// export marca OBLIGATORIA bloquea el submit igual que un `required: true`, y
// la vía de escape es el toggle ⊘ — el analista declara que este archivo no
// trae esa columna, queda asentado en el perfil del cliente (viaja dentro de
// `mapping` como OMITIDO, ver contracts.js) y el concepto se computa como sin
// dato, no como cero. Mismo patrón visual que el panel "Columnas del Tabulado"
// del Paso 2 (renderTabExtraConfig, controlsWizard.js) a propósito; no se
// extrajo un componente compartido para no atar las dos superficies.

/**
 * ¿Este campo ofrece el toggle ⊘? Sólo OBLIGATORIA por contrato y sin
 * `required` legado: CLAVE no admite omisión (sin eso el parser ni puede leer
 * el archivo) y un `required: true` de la ficha sigue bloqueando duro, sin
 * salida — dársela le sacaría una obligación que ya existía (el contrato es
 * un piso, nunca un techo, D-045).
 */
export function puedeOmitirse(fileType, field) {
  return !field.required && necessityOfKey(fileType, field.key) === NECESSITY.OBLIGATORIA;
}

/**
 * Campos que impiden confirmar el mapeo: bloquean (por contrato o por flag
 * legado, ver blocksProgress) y no están resueltos. `OMITIDO` cuenta como
 * resuelto — sin esa salida, activar el bloqueo de OBLIGATORIA habría roto la
 * carga de cualquier NR al que le falte uno de los 18 conceptos, y ningún
 * cliente los tiene todos (D-041 punto 4).
 *
 * Pero sólo donde el campo la ofrece: un OMITIDO en un campo que no admite ⊘
 * (una CLAVE, un required legado — sólo puede venir de un perfil guardado
 * corrupto o editado a mano, la UI no lo escribe) NO cuenta como resuelto.
 * Si contara, el parser recibiría una "columna" que ninguna fila trae y
 * seguiría de largo con 0 filas — el default silencioso exacto que el gate
 * existe para cortar.
 */
export function pendingUploadRequirements(fileType, fields, mapping) {
  return fields.filter(f => {
    if (!blocksProgress(fileType, f.key, f.required)) return false;
    const val = mapping?.[f.key];
    if (esOmitido(val)) return !puedeOmitirse(fileType, f);
    return !val;
  });
}

/** Texto del toast de faltantes: nombra las columnas y ofrece el ⊘ sólo si
 * alguna de las que faltan lo admite (una CLAVE o un required legado no
 * tienen esa salida y ofrecerla mentiría). */
function faltantesToast(fileType, faltantes) {
  const labels    = faltantes.map(f => f.label).join(', ');
  const omisibles = faltantes.filter(f => puedeOmitirse(fileType, f)).length;
  const salida = omisibles === 0 ? ''
    : omisibles === 1 ? ' — o declarala ausente con ⊘'
    : ' — o declaralas ausentes con ⊘';
  return `Falta completar: ${labels}${salida}`;
}

// Los tramos del campo que cambian con el toggle — compartidos por el
// formulario de mapeo y el panel de remapeo para que los dos rendericen la
// omisión exactamente igual.
function omitBadgeHtml(omitido) {
  return `<span data-fu-omit-badge style="color:var(--color-text-muted);font-size:var(--text-xs);${omitido ? '' : 'display:none;'}"> ⊘ declarada ausente</span>`;
}
function omitButtonHtml(key, omitido) {
  return `<button type="button" class="btn btn--sm ${omitido ? 'btn--secondary' : 'btn--ghost'}"
    data-fu-omit="${escHtml(key)}" aria-pressed="${omitido}"
    title="Declarar que este archivo no trae esta columna">⊘</button>`;
}
function omitHintHtml(omitido) {
  return `<div data-fu-omit-hint class="text-muted" style="font-size:var(--text-xs);margin-top:2px;${omitido ? '' : 'display:none;'}">No se resuelve — se computa como sin dato, no como cero.</div>`;
}

/**
 * Cablea la muestra de valores: cuando el analista cambia de columna, la muestra
 * y el aviso se rehacen para la columna nueva. Sin esto quedan mostrando los
 * valores de la anterior, que es peor que no mostrar nada.
 *
 * Mismo cableado para las TRES superficies donde se elige una columna: el
 * formulario de mapeo, el panel de remapeo y el panel "Columnas del Tabulado"
 * del Paso 2 (que lo importa de acá, igual que ya importa
 * `matchLevel`/`matchBadge`). Cada una pasa su propio `hintFor`, porque los
 * valores salen de distinto lado — la vista previa del archivo que se está
 * subiendo, o las filas ya parseadas del Tabulado.
 *
 * El contrato del markup es el mismo en las tres: un contenedor
 * `data-fu-field-group="<clave>"` con un `<select>` y un `data-fu-col-hint`
 * adentro. Un grupo al que le falte cualquiera de los dos se saltea en vez de
 * explotar: el campo sigue funcionando, sólo se queda sin muestra.
 *
 * @param {HTMLElement} scope
 * @param {(key: string, col: string) => string} hintFor
 */
export function wireColumnHints(scope, hintFor) {
  scope.querySelectorAll('[data-fu-field-group]').forEach(group => {
    const key  = group.dataset.fuFieldGroup;
    const sel  = group.querySelector('select');
    const hint = group.querySelector('[data-fu-col-hint]');
    if (!sel || !hint) return;
    sel.addEventListener('change', () => { hint.innerHTML = hintFor(key, sel.value); });
  });
}

/**
 * Cablea los toggles ⊘ de un formulario ya renderizado. El estado vive en el
 * Set `omitted` (clave del campo declarada ausente) y el DOM se actualiza en
 * el lugar, en vez de re-renderizar el formulario entero como hace el panel
 * del Paso 2 — acá lo que el analista ya eligió en los otros selects (y el
 * modo de nombre) vive sólo en el DOM hasta el submit, y un re-render lo
 * perdería.
 */
function wireOmitToggles(scope, omitted) {
  scope.querySelectorAll('[data-fu-omit]').forEach(btn => {
    btn.addEventListener('click', () => {
      const key   = btn.dataset.fuOmit;
      const group = btn.closest('[data-fu-omit-group]');
      const on    = !omitted.has(key);
      if (on) omitted.add(key); else omitted.delete(key);

      const sel = group.querySelector('select');
      sel.disabled = on;
      sel.style.opacity = on ? '0.6' : '';
      if (on) sel.value = '';
      btn.classList.toggle('btn--secondary', on);
      btn.classList.toggle('btn--ghost', !on);
      btn.setAttribute('aria-pressed', String(on));
      const show = (attr, visible) => {
        const el = group.querySelector(`[${attr}]`);
        if (el) el.style.display = visible ? '' : 'none';
      };
      show('data-fu-omit-badge', on);
      show('data-fu-match-badge', !on);
      show('data-fu-omit-hint', on);
      // Al declarar la columna ausente, el select queda vacío: la muestra de
      // valores de la columna que estaba elegida antes tiene que irse con ella,
      // o queda afirmando algo sobre una columna que ya no está seleccionada.
      const hint = group.querySelector('[data-fu-col-hint]');
      if (hint) hint.innerHTML = '';
    });
  });
}

// Una columna sin título llega nombrada como la nombra `sheet_to_json`
// ('__EMPTY', '__EMPTY_1'…, ver `nombrarColumnasSinTitulo` del Reporte de
// Rendimiento). Al analista se le muestra por su posición, no por ese nombre.
function headerLabel(h, headers) {
  if (!/^__EMPTY(_\d+)?$/.test(h)) return h;
  const pos = (headers || []).indexOf(h) + 1;
  return pos > 0 ? `(sin título — columna ${pos})` : '(sin título)';
}

const MAX_AVISOS = 5;

/** Lo que el lector avisó del archivo, con su texto: el número solo no le dice al analista qué mirar. */
export function parserWarningsHtml(warnings) {
  if (!warnings?.length) return '';
  const resto = warnings.length - MAX_AVISOS;
  const items = [...warnings.slice(0, MAX_AVISOS).map(w => escHtml(w)), ...(resto > 0 ? [`y ${resto} más`] : [])];
  return `
    <div class="alert alert--warning" data-fu-warnings style="margin-top:var(--sp-2);padding:var(--sp-2) var(--sp-3);font-size:var(--text-sm);">
      <ul style="margin:0;padding-left:var(--sp-4);">${items.map(t => `<li>${t}</li>`).join('')}</ul>
    </div>`;
}

const tablaDeFilas = (headers, preview) => `
  <div style="overflow-x:auto;">
    <table class="data-table data-table--compact">
      <thead><tr>${headers.map(h => `<th>${escHtml(headerLabel(h, headers))}</th>`).join('')}</tr></thead>
      <tbody>
        ${preview.slice(0, 3).map(row =>
          `<tr>${headers.map((_, i) => `<td>${escHtml(fmtPreviewCell(row[i]))}</td>`).join('')}</tr>`
        ).join('')}
      </tbody>
    </table>
  </div>`;

/** «7 de 7 resueltas» / «6 de 7 resueltas, 1 no viene». */
function resumenColumnas(fields, mapping, headers) {
  const omitidas = fields.filter(f => esOmitido(mapping?.[f.key])).length;
  const conColumna = fields.filter(f => !esOmitido(mapping?.[f.key]) && headers.includes(mapping?.[f.key])).length;
  return `${conColumna} de ${fields.length} resueltas${omitidas ? `, ${omitidas} no ${omitidas === 1 ? 'viene' : 'vienen'}` : ''}`;
}

function renderAlreadyLoaded(container, existingData, onReplace, onComplete) {
  marcar(container, 'cargado');
  receptores.set(container, (files, opts) => {
    // Uno que no se puede leer no saca al que estaba.
    const sirven = files.filter(f => isAcceptedFile(existingData.fileType, f));
    if (!sirven.length) { showToast(`"${files[0]?.name}" no es ${fileFormatFor(existingData.fileType).noun}. Queda el que estaba.`, 'warning'); return; }
    onReplace();
    entregarArchivos(container, sirven, opts);
  });
  escucharSoltar(container, { alSoltar: (files) => soltarEn(container, files) });
  const { fileName, parseMetadata, fileType, mapping, headers, preview, arrayBuffer, clientCode: dataClientCode } = existingData;
  // Lo que avisó el lector y los importes que no se pudieron leer en las columnas elegidas.
  const avisos  = [...(parseMetadata?.warnings || []), ...unreadableAmountsOf([existingData]).map(a => `«${a.columna}»: ${a.mensaje}`)];
  const nAvisos = avisos.length;
  const warns = nAvisos
    ? `<span class="badge badge--warning" style="margin-left:var(--sp-2);">${nAvisos} aviso${nAvisos === 1 ? '' : 's'}</span>` : '';

  // La declara la ficha del tipo (`meta` en fileTypes.js). Antes era una cadena
  // de 11 `||` acá: el tipo que no estaba en la lista caía al molde equivocado
  // sin que nada avisara.
  const metaLine = metaLineFor(fileType, parseMetadata);

  // Sección colapsada de mapeo de columnas (solo si el tipo tiene campos de mapping y se guardó
  // el arrayBuffer de esta sesión — permite ajustar el mapeo sin re-subir el archivo)
  const fields = fieldsFor(fileType);
  const canRemap = fields.length > 0 && headers?.length > 0 && arrayBuffer;
  // El option vacío dice qué hacer, no cómo se llama el estado en el que está
  // ("— Sin asignar —"). El value sigue siendo '': para el gate y para el
  // mapeo, "sin elegir" no cambió de significado.
  const placeholder = `Elegí la columna del ${fileTypeLabel(fileType)}…`;
  const opts = (selected = '') => ['', ...((headers) || [])]
    .map(h => `<option value="${escHtml(h)}" ${h === selected ? 'selected' : ''}>${escHtml(headerLabel(h, headers)) || escHtml(placeholder)}</option>`)
    .join('');

  // Omisiones declaradas (⊘) del mapeo confirmado — mismo Set y mismo cableado
  // que el formulario de mapeo inicial (ver la sección "Omisión declarada"
  // arriba). Sin esto, un OMITIDO persistido se dibujaría como select vacío y
  // "Aplicar cambios" lo pisaría en silencio.
  const omitted = canRemap
    ? new Set(fields.filter(f => esOmitido(mapping?.[f.key])).map(f => f.key))
    : new Set();

  // Igual que en el formulario de mapeo: la muestra sale de la vista previa que
  // viajó con los datos del archivo. Si no la hay (datos de otra sesión sin
  // `preview`), `columnValuesFromMatrix` devuelve vacío y no se dibuja nada — no
  // se inventa una muestra ni se vuelve a parsear el workbook en cada render.
  const hintFor = (key, col) => columnHintHtml(
    columnValuesFromMatrix(preview, headers, col),
    typeOfKey(fileType, key),
    { esc: escHtml },
  );

  const remapHtml = canRemap ? `
    <details style="margin-top:var(--sp-1);">
      <summary style="cursor:pointer;font-size:var(--text-sm);color:var(--accion);list-style:none;display:flex;align-items:center;gap:var(--sp-2);user-select:none;padding:var(--sp-1) 0;">
        <span>▸</span> Ver / ajustar mapeo de columnas <span class="text-muted">(${resumenColumnas(fields, mapping, headers)})</span>
      </summary>
      <div style="margin-top:var(--sp-2);padding:var(--sp-3);background:var(--color-surface);border:1px solid var(--color-border);border-radius:var(--radius-md);">
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:var(--sp-2) var(--sp-3);margin-bottom:var(--sp-3);">
          ${fields.map(f => {
            const omitido = omitted.has(f.key);
            const val = omitido ? '' : (mapping?.[f.key] || '');
            // Sólo se marca el estado "sin asignar". Acá el mapeo ya está
            // confirmado, así que distinguir "✓ auto" de "↺ sesión anterior"
            // sería informar el origen del pre-completado del momento de la
            // carga — un dato ya viejo que puede mentir. Lo que sí sigue siendo
            // cierto es que la columna quedó vacía, y sin el aviso se ve igual
            // que una mapeada (mismo criterio que el panel "Columnas del
            // Tabulado" del Paso 2). Una omitida no está vacía: está resuelta.
            const level = (val || omitido) ? 'none' : 'warn';
            const style = matchSelectStyle(level);
            // El asterisco tiene que coincidir con lo que el gate de abajo
            // realmente exige — si no, un campo bloqueante sale sin marcar.
            const esBloqueante = blocksProgress(fileType, f.key, f.required);
            const puedeOmitir  = puedeOmitirse(fileType, f);
            const selectHtml = `
                <select class="form-select" data-fu-remap-key="${escHtml(f.key)}"${omitido ? ' disabled' : ''} style="font-size:var(--text-sm);${style}${omitido ? 'opacity:0.6;' : ''}">
                  ${opts(val)}
                </select>`;
            return `
              <div class="form-group" style="margin-bottom:0;" data-fu-field-group="${escHtml(f.key)}"${puedeOmitir ? ` data-fu-omit-group="${escHtml(f.key)}"` : ''}>
                <label class="form-label ${esBloqueante ? 'form-label--required' : ''}" style="font-size:var(--text-sm);">${escHtml(f.label)}${puedeOmitir
                  ? `<span data-fu-match-badge${omitido ? ' style="display:none;"' : ''}>${matchBadge(level)}</span>${omitBadgeHtml(omitido)}`
                  : matchBadge(level)}</label>
                ${puedeOmitir
                  ? `<div style="display:flex;gap:var(--sp-2);align-items:center;">${selectHtml}${omitButtonHtml(f.key, omitido)}</div>${omitHintHtml(omitido)}`
                  : selectHtml}
                <div data-fu-col-hint>${omitido ? '' : hintFor(f.key, val)}</div>
              </div>
            `;
          }).join('')}
        </div>
        <button type="button" class="btn btn--secondary btn--sm" id="js-remap-apply">Aplicar columnas</button>
      </div>
    </details>
  ` : '';

  const filasHtml = fields.length === 0 && headers?.length && preview?.length ? `
    <details class="resueltas" data-fu-filas><summary>Ver las primeras filas</summary>${tablaDeFilas(headers, preview)}</details>` : '';

  container.innerHTML = `
    <div class="dropzone dropzone--loaded">
      <span class="dropzone__icon" aria-hidden="true">✓</span>
      <div class="dropzone__body">
        <div class="dropzone__title">${escHtml(fileTypeLabel(fileType))}</div>
        <div class="dropzone__meta">
          <span class="dropzone__file">${escHtml(fileName)}</span>
          <span>·</span>
          <span>${metaLine}</span>
          ${warns}
          ${existingData.siglaMismatch
            ? `<span class="dropzone__warnchip" title="El nombre del archivo no trae la sigla de este reporte. Lo estás usando igual.">sigla no coincide</span>`
            : ''}
          ${existingData.deLaApp === 'autor' ? '<span class="dropzone__warnchip">lo armó esta app</span>' : ''}
        </div>
      </div>
      <button class="btn btn--ghost btn--sm" id="js-replace-btn">Cambiar archivo</button>
    </div>
    ${parserWarningsHtml(avisos)}
    ${remapHtml}${filasHtml}
  `;
  // El archivo ya está confirmado — avisamos al wizard sin esperar click adicional
  onComplete(existingData);
  container.querySelector('#js-replace-btn').addEventListener('click', onReplace);

  if (canRemap) {
    const raiz = container.firstElementChild;
    const ponerAlDia = seguirCorrecciones(container, {
      clientCode: dataClientCode, fileType, fileName: () => fileName, sigue: () => raiz.isConnected, mapping: () => mapping, headers: () => headers,
      aplicar: (nuevo) => renderAlreadyLoaded(container, { ...existingData, ...parseFor(fileType, arrayBuffer, nuevo), mapping: nuevo }, onReplace, onComplete),
    });
    wireOmitToggles(container, omitted);
    wireColumnHints(container, hintFor);
    container.querySelector('#js-remap-apply')?.addEventListener('click', async () => {
      const btn = container.querySelector('#js-remap-apply');
      btn.disabled = true;
      btn.textContent = 'Reprocesando…';
      const newMapping = {};
      container.querySelectorAll('[data-fu-remap-key]').forEach(sel => {
        const k = sel.dataset.fuRemapKey;
        if (omitted.has(k)) newMapping[k] = OMITIDO;
        else if (sel.value) newMapping[k] = sel.value;
      });

      // Mismo gate que el formulario de carga inicial (ver el submit de
      // renderMappingForm). Este panel no lo tenía: se podía vaciar una columna
      // obligatoria, reprocesar, y quedaba persistida en el perfil del cliente
      // para la próxima corrida. Los `throw` de los parsers tapaban sólo las
      // columnas identificatorias (legajo, empleado, CC, F. BAJA); seis campos
      // declarados `required: true` —puesto, ID/nombre de centro de costo,
      // departamento de Cat. Empleados, PRECIO de Rendimiento y COSTO TOTAL—
      // se podían dejar vacíos desde acá sin que nada avisara.
      const faltantes = pendingUploadRequirements(fileType, fields, newMapping);
      if (faltantes.length) {
        showToast(faltantesToast(fileType, faltantes), 'warning');
        btn.disabled = false;
        btn.textContent = '✓ Aplicar cambios';
        return;
      }

      try {
        const result = parseFor(fileType, arrayBuffer, newMapping);
        if (dataClientCode) await saveFileProfile(dataClientCode, fileType, newMapping).catch(() => {});
        const newData = { ...existingData, ...result, mapping: newMapping };
        // Re-render: el nuevo renderAlreadyLoaded llamará a onComplete con los datos actualizados
        renderAlreadyLoaded(container, newData, onReplace, onComplete);
        avisarCorreccion({ container, clientCode: dataClientCode, fileType, antes: mapping, ahora: newMapping });
      } catch (err) {
        showToast('No se pudo volver a leer el archivo. ' + mensajeError(err), 'danger');
        btn.disabled = false;
        btn.textContent = '✓ Aplicar cambios';
      }
    });
    ponerAlDia(existingData);
  }
}

const preguntaHtml = (n, total) => (n === total
  ? 'Es la primera vez con este archivo: decime qué columna es cada una.'
  : `Ya están ${total - n} de ${total} columnas. ${n === 1 ? 'Falta una sola respuesta.' : `Faltan ${n} respuestas.`}`);

/** Por qué se pregunta esta columna, y las que más se parecen para elegirla de un toque. */
function motivoHtml(motivo, { era, val, esBloqueante, puedeOmitir, opciones }) {
  const salida = puedeOmitir ? ' Si este archivo no la trae, tocá ⊘.' : esBloqueante ? '' : ' Es optativa: si no viene, dejala vacía.';
  const texto = {
    'no-esta': `La última vez era «${era}» y este archivo no la trae.${val ? ' Encontré ésta: fijate si es la misma.' : salida}`,
    contenido: 'Se reconoció por el título, pero lo que trae no parece lo que va acá. Miralo antes de confirmar.',
    volvio: '',
    parecida: 'La elegí porque el nombre se parece, no porque sea el mismo. Miralo antes de confirmar.',
    aparecio: 'El mes pasado quedó vacía y este archivo la trae. Elegila, o dejala vacía si no va.',
    falta: `No la reconocí.${salida}`,
  }[motivo];
  return `
    ${texto ? `<div class="pregunta__motivo" data-fu-motivo="${motivo}">${escHtml(texto)}</div>` : ''}
    ${!val && !['contenido', 'parecida'].includes(motivo) && opciones.length ? `<div class="pregunta__chips">${opciones.map(h => `<button type="button" class="legxctrl__chip" data-fu-candidata="${escHtml(h)}">${escHtml(headerLabel(h, null))}</button>`).join('')}</div>` : ''}`;
}

function renderMappingForm(container, {
  headers, preview, fileType, savedMapping, autoDetected, omitCandidates, autoKeys = [], missingColumns = {}, aparecidas = {},
  preguntar = null, fileName, onConfirm, onCancel,
}) {
  marcar(container, 'preguntando');
  const fields    = fieldsFor(fileType);
  const conNombre = hasNameMapping(fileType);
  // Con `preguntar` (D-165) arriba van sólo las columnas por resolver y las demás quedan plegadas. Siguen
  // siendo el mismo formulario: lo que se confirma es todo, se lo haya mirado o no.
  const acotado = !!preguntar && fields.length > 0;

  // Omisiones declaradas (⊘): arranca de lo que traiga el perfil guardado —
  // sin esto, un OMITIDO persistido se perdería en silencio al reconfirmar
  // (el select no tiene option que matchee y cae a "— Seleccioná —"). Vive en
  // este Set mientras el formulario está abierto; al confirmar viaja dentro
  // de `mapping`.
  const omitted = new Set(fields.filter(f => esOmitido(savedMapping?.[f.key]) && puedeOmitirse(fileType, f)).map(f => f.key));

  // Detectar el modo de nombre guardado previamente
  let savedNombreMode = 'junto'; // 'junto' = una columna, 'separado' = dos columnas
  if (savedMapping?.apellidoColumn || savedMapping?.nombreColumn) savedNombreMode = 'separado';
  if (savedMapping?.nombreApellidoColumn) savedNombreMode = 'junto';

  // Preview de las primeras filas
  const previewHtml = preview?.length ? `
    <details style="margin-bottom:var(--sp-3);">
      <summary style="cursor:pointer;font-size:var(--text-sm);color:var(--accion);margin-bottom:var(--sp-2);">
        Vista previa del archivo (${preview.slice(0, 3).length} filas)
      </summary>
      ${tablaDeFilas(headers, preview)}
    </details>
  ` : '';

  // Construir opciones del selector de columnas
  const placeholder = `Elegí la columna del ${fileTypeLabel(fileType)}…`;
  const opts = (selected = '') => ['', ...headers]
    .map(h => `<option value="${escHtml(h)}" ${h === selected ? 'selected' : ''}>${escHtml(headerLabel(h, headers)) || escHtml(placeholder)}</option>`)
    .join('');

  // Muestra de valores reales de la columna elegida + aviso si su contenido no
  // se parece a lo que el contrato espera ahí. El archivo todavía no se parseó,
  // así que los valores salen de la vista previa (filas de array alineadas con
  // `headers`), no de `parsedRows`.
  const hintFor = (key, col) => columnHintHtml(
    columnValuesFromMatrix(preview, headers, col),
    typeOfKey(fileType, key),
    { esc: escHtml },
  );

  // Calidad del match pre-completado para un campo: usa las mismas
  // `matchLevel`/`matchSelectStyle`/`matchBadge` exportadas más abajo en este
  // módulo (antes eran una copia local que ya había divergido de la exportada
  // en los dos hex de "warn" — ver auditoría de escalabilidad, hallazgo #3).
  const hasSavedMapping = !!savedMapping;
  const fieldLevel = (val, key) => matchLevel(val, { autoDetected: autoDetected || autoKeys.includes(key), hasSavedMapping });
  // La columna de la vez pasada que este archivo ya no trae: hay que decir cuál era para poder buscar la nueva.
  const missingHint = (key, val) => (!missingColumns[key] ? '' : `
            <div data-fu-missing-column style="color:var(--color-warning);font-size:var(--text-xs);margin-top:2px;">⚠ La columna de la vez pasada ya no está en el archivo: «${escHtml(missingColumns[key])}». ${val ? 'Fijate si es ésta.' : 'Elegí cuál va ahora, o no se va a comparar.'}</div>`);

  // Campos estándar en grid horizontal
  const ocupadas = Object.values(savedMapping || {}).filter(v => typeof v === 'string' && headers.includes(v));
  const camposHtml = (lista) => `
    <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:var(--sp-2) var(--sp-3);margin-bottom:var(--sp-3);">
      ${lista.map(f => {
        const motivo  = acotado ? preguntar.get(f.key) : null;
        const omitido = omitted.has(f.key);
        // Una columna guardada que este archivo no trae es una sin asignar: el select ya la dibuja vacía.
        const guardada = esOmitido(savedMapping?.[f.key]) ? '' : (savedMapping?.[f.key] || '');
        const era   = missingColumns[f.key] || guardada;
        const val   = headers.includes(guardada) ? guardada : '';
        const level = fieldLevel(val, f.key);
        const style = matchSelectStyle(level);
        const esBloqueante = blocksProgress(fileType, f.key, f.required);
        const puedeOmitir  = puedeOmitirse(fileType, f);
        const candidata    = omitido ? omitCandidates?.[f.key] : null;
        const selStyle     = `${style}${omitido ? 'opacity:0.6;' : ''}`;
        const selectHtml = `
            <select class="form-select" name="${f.key}"${omitido ? ' disabled' : ''}${selStyle ? ` style="${selStyle}"` : ''}>
              ${opts(val)}
            </select>`;
        return `
          <div class="form-group" style="margin-bottom:0;" data-fu-field-group="${escHtml(f.key)}"${puedeOmitir ? ` data-fu-omit-group="${escHtml(f.key)}"` : ''}>
            <label class="form-label ${esBloqueante ? 'form-label--required' : ''}">${f.label}${puedeOmitir
              ? `<span data-fu-match-badge${omitido ? ' style="display:none;"' : ''}>${matchBadge(level)}</span>${omitBadgeHtml(omitido)}`
              : matchBadge(level)}</label>
            ${puedeOmitir
              ? `<div style="display:flex;gap:var(--sp-2);align-items:center;">${selectHtml}${omitButtonHtml(f.key, omitido)}</div>${omitHintHtml(omitido)}`
              : selectHtml}
            ${motivo ? motivoHtml(motivo, { era, val, esBloqueante, puedeOmitir, opciones: motivo === 'volvio' ? [] : [...new Set([...(aparecidas[f.key] ? [aparecidas[f.key]] : []), ...candidatas([f.label, f.key.replace(/([A-Z])/g, ' $1')], headers, ocupadas)])].slice(0, 3) }) : ''}
            ${candidata ? `<div class="text-muted" style="font-size:var(--text-xs);margin-top:2px;">${icon('auto')} Este archivo trae una columna candidata («${escHtml(candidata)}») — destildá el ⊘ si el cliente empezó a liquidarla.</div>` : ''}
            ${motivo ? '' : missingHint(f.key, val)}
            <div data-fu-col-hint>${omitido ? '' : hintFor(f.key, val)}</div>
          </div>
        `;
      }).join('')}
    </div>
  `;
  const resueltas = acotado ? fields.filter(f => !preguntar.has(f.key)) : [];
  const stdFieldsHtml = fields.length === 0 ? '' : !acotado ? camposHtml(fields) : `
    ${camposHtml(fields.filter(f => preguntar.has(f.key)))}
    ${resueltas.length ? `
      <details class="resueltas" data-fu-resueltas>
        <summary>${resueltas.length === 1 ? 'Ver la columna que ya está' : `Ver las ${resueltas.length} columnas que ya están`}</summary>
        ${camposHtml(resueltas)}
      </details>` : ''}`;

  // Sección especial de nombre (solo para formatos tabulados)
  const valNAC = savedMapping?.nombreApellidoColumn || '';
  const valAp  = savedMapping?.apellidoColumn || '';
  const valNm  = savedMapping?.nombreColumn || '';
  const lvlNAC = fieldLevel(valNAC, 'nombreApellidoColumn');
  const lvlAp  = fieldLevel(valAp, 'apellidoColumn');
  const lvlNm  = fieldLevel(valNm, 'nombreColumn');

  const nombreHtml = conNombre ? `
    <div class="form-group" style="margin-top:var(--sp-2);">
      <label class="form-label">Apellido y nombre del empleado</label>
      <p class="form-hint" style="margin-bottom:var(--sp-3);">
        ¿Cómo aparecen en el archivo?
      </p>
      <div style="display:flex;flex-direction:column;gap:var(--sp-2);margin-bottom:var(--sp-4);">
        <label style="display:flex;align-items:center;gap:var(--sp-2);cursor:pointer;">
          <input type="radio" name="nombre_mode" value="junto"
            ${savedNombreMode === 'junto' ? 'checked' : ''}>
          <span>En <strong>una sola columna</strong> (ej: "Sanguinetti Javier" o "SANGUINETTI, JAVIER")</span>
        </label>
        <label style="display:flex;align-items:center;gap:var(--sp-2);cursor:pointer;">
          <input type="radio" name="nombre_mode" value="separado"
            ${savedNombreMode === 'separado' ? 'checked' : ''}>
          <span>En <strong>columnas separadas</strong> (una para apellido, otra para nombre)</span>
        </label>
        <label style="display:flex;align-items:center;gap:var(--sp-2);cursor:pointer;">
          <input type="radio" name="nombre_mode" value="ninguno">
          <span>No hay columna de nombre en este archivo</span>
        </label>
      </div>

      <!-- Modo: una sola columna -->
      <div id="js-nombre-junto" style="display:${savedNombreMode === 'junto' ? 'block' : 'none'};">
        <label class="form-label">Columna con el nombre completo${matchBadge(lvlNAC)}</label>
        <select class="form-select" name="nombreApellidoColumn" style="max-width:360px;${matchSelectStyle(lvlNAC)}">
          ${opts(valNAC)}
        </select>
      </div>

      <!-- Modo: columnas separadas -->
      <div id="js-nombre-separado" style="display:${savedNombreMode === 'separado' ? 'block' : 'none'};">
        <div class="form-group">
          <label class="form-label">Columna de Apellido${matchBadge(lvlAp)}</label>
          <select class="form-select" name="apellidoColumn" style="max-width:360px;${matchSelectStyle(lvlAp)}">
            ${opts(valAp)}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Columna de Nombre${matchBadge(lvlNm)}</label>
          <select class="form-select" name="nombreColumn" style="max-width:360px;${matchSelectStyle(lvlNm)}">
            ${opts(valNm)}
          </select>
        </div>
      </div>
    </div>
  ` : '';

  const hasSaved = savedMapping && Object.keys(savedMapping).length > 0;
  const savedMsg = autoDetected
    ? `${icon('auto')} Se detectaron las columnas automáticamente — verificá que sean correctas.`
    : `${icon('guardar')} Se pre-completó con el perfil guardado — verificá que siga siendo correcto.`;

  container.innerHTML = `
    <div class="alert alert--info" style="margin-bottom:var(--sp-2);padding:var(--sp-2) var(--sp-3);font-size:var(--text-sm);">
      ${icon('hoja')} <div><strong>${escHtml(fileName)}</strong>${acotado ? ` (${escHtml(fileTypeLabel(fileType))}).` : ` — ${headers.length} columnas detectadas.`}
      ${acotado && preguntar.size ? preguntaHtml(preguntar.size, fields.length)
        : hasSaved ? savedMsg : fields.length ? 'Primera vez: indicá qué columna corresponde a cada campo.' : 'Mirá las primeras filas y confirmá que sea el archivo correcto.'}</div>
    </div>
    ${previewHtml}
    <form id="js-mapping-form">
      ${stdFieldsHtml}
      ${nombreHtml}
      <div style="display:flex;gap:var(--sp-2);margin-top:var(--sp-3);">
        <button type="submit" class="btn btn--secondary btn--sm">Confirmar columnas y leer archivo</button>
        <button type="button" class="btn btn--ghost btn--sm" id="js-cancel-mapping">← Cancelar</button>
      </div>
    </form>
  `;

  wireOmitToggles(container.querySelector('#js-mapping-form'), omitted);
  wireColumnHints(container.querySelector('#js-mapping-form'), hintFor);
  container.querySelectorAll('[data-fu-candidata]').forEach(btn => btn.addEventListener('click', () => {
    const sel = btn.closest('[data-fu-field-group]').querySelector('select');
    if (sel.disabled) return;
    sel.value = btn.dataset.fuCandidata;
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  }));

  // Toggle para mostrar/ocultar las secciones de nombre
  if (conNombre) {
    const junto    = container.querySelector('#js-nombre-junto');
    const separado = container.querySelector('#js-nombre-separado');
    container.querySelectorAll('[name="nombre_mode"]').forEach(radio => {
      radio.addEventListener('change', () => {
        junto.style.display    = radio.value === 'junto'    ? 'block' : 'none';
        separado.style.display = radio.value === 'separado' ? 'block' : 'none';
      });
    });
  }

  // Submit del formulario de mapeo
  container.querySelector('#js-mapping-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const form    = e.target;
    const mapping = {};

    // Campos estándar. Una omisión declarada viaja como OMITIDO: cuenta como
    // resuelta para el gate y como ausencia real (null, no cero) para el
    // control — ver contracts.js.
    fields.forEach(f => {
      if (omitted.has(f.key)) { mapping[f.key] = OMITIDO; return; }
      const val = form.querySelector(`[name="${f.key}"]`)?.value;
      if (val) mapping[f.key] = val;
    });

    // Campos de nombre (según el modo elegido)
    if (conNombre) {
      const mode = form.querySelector('[name="nombre_mode"]:checked')?.value;
      if (mode === 'junto') {
        const val = form.querySelector('[name="nombreApellidoColumn"]')?.value;
        if (val) mapping.nombreApellidoColumn = val;
      } else if (mode === 'separado') {
        const ap = form.querySelector('[name="apellidoColumn"]')?.value;
        const nm = form.querySelector('[name="nombreColumn"]')?.value;
        if (ap) mapping.apellidoColumn = ap;
        if (nm) mapping.nombreColumn   = nm;
      }
    }

    // Validar campos requeridos — deriva de EXPORT_CONTRACTS (CLAVE y
    // OBLIGATORIA bloquean, ver blocksProgress) para toda clave que algún
    // export ya consuma; cae a `f.required` para lo que todavía no está
    // contratado. OMITIDO cuenta como resuelto.
    const faltantes = pendingUploadRequirements(fileType, fields, mapping);
    if (faltantes.length) {
      showToast(faltantesToast(fileType, faltantes), 'warning');
      return;
    }

    onConfirm(mapping);
  });

  container.querySelector('#js-cancel-mapping')
    .addEventListener('click', onCancel);

  // Esc para cancelar el formulario de mapeo
  container.querySelector('#js-mapping-form').addEventListener('keydown', (e) => {
    if (e.key === 'Escape') onCancel();
  });
}

// ── Helpers de calidad de match para selects de columnas ─────────────────────
// matchLevel: devuelve 'exact' | 'saved' | 'warn' | 'none'
//   exact  — valor pre-completado por auto-detección en esta carga
//   saved  — valor pre-completado desde el perfil de sesión anterior
//   warn   — había mapping pero el campo quedó vacío
//   none   — sin dato previo
export function matchLevel(val, { autoDetected, hasSavedMapping }) {
  if (autoDetected && val)              return 'exact';
  if (!autoDetected && hasSavedMapping && val) return 'saved';
  if (hasSavedMapping && !val)          return 'warn';
  return 'none';
}

export function matchSelectStyle(level) {
  if (level === 'exact') return 'border-color:var(--color-match-exact);background:var(--color-match-exact-bg);';
  if (level === 'saved') return 'border-color:var(--color-match-saved);background:var(--color-match-saved-bg);';
  if (level === 'warn')  return 'border-color:var(--color-warning);background:var(--color-warning-bg);';
  return '';
}

export function matchBadge(level) {
  if (level === 'exact') return ' <span style="color:var(--color-match-exact);font-size:var(--text-xs);font-weight:600;">✓ auto</span>';
  if (level === 'saved') return ' <span style="color:var(--color-match-saved);font-size:var(--text-xs);">↺ sesión anterior</span>';
  if (level === 'warn')  return ' <span style="color:var(--color-warning);font-size:var(--text-xs);">⚠ sin asignar</span>';
  return '';
}

function fmtPreviewCell(val) {
  if (val instanceof Date) {
    const d = String(val.getDate()).padStart(2, '0');
    const m = String(val.getMonth() + 1).padStart(2, '0');
    return `${d}/${m}/${val.getFullYear()}`;
  }
  return String(val ?? '');
}

function escHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
