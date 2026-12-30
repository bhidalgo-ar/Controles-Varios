// script.js — Arma el paso a paso de un control: la lista de escenas que reproduce la Guía.
//
// No dibuja nada ni toca la página: recibe el control del registry y lo que cuenta de él
// content.js, y devuelve [{ id, screen, title, text, data }]. `text` es el subtítulo y lo que
// se lee en voz alta; `data` es lo que necesita el dibujo (screens.js).
//
// Los pasos salen de `help.how` del registry. Acá se suman los que son iguales para todos
// (elegir el cliente, pedir el paquete, exportar), así no se escriben 47 veces.

const TITLES = {
  download: 'Bajá los archivos',
  files:    'Cargá los archivos',
  config:   'Revisá la configuración',
  run:      'Ejecutá',
  result:   'Mirá el resultado',
  export:   'Descargá el archivo',
};

const withoutOptional = (label) => String(label).replace(/\s*\(opcional\)|,\s*opcional(?=\))|,?\s*opcional\s*$/i, '').trim();

/** El nombre del control como se lee en la lista del Paso 1, con su variante si tiene. */
export function controlName(ctrl) {
  return ctrl.group?.mode ? `${ctrl.group.label} (${ctrl.group.mode})` : ctrl.label;
}

/** Los archivos que pide el control en el Paso 2, en el orden de la pantalla. */
export function controlFiles(ctrl) {
  const files = (ctrl.additionalFiles || []).map(f => ({ name: withoutOptional(f.label), optional: !!f.optional }));
  if (ctrl.tabRequired) files.unshift({ name: 'Tabulado', optional: false });
  return files;
}

/** De qué sistema sale lo que se baja en un paso, si el texto lo dice. */
function originOf(text) {
  if (/axton/i.test(text)) return 'Axton';
  if (/meta4|\bM4\b/i.test(text)) return 'Meta4';
  if (/cliente/i.test(text)) return 'Cliente';
  return 'Origen';
}

// Qué archivos toca cada paso de carga (o de descarga). Un paso que arranca con "(Opcional)" carga las
// opcionales; los otros se reparten las obligatorias en orden y el último se lleva el resto.
function filledByStep(steps, files) {
  const required = files.map((f, i) => ({ ...f, i })).filter(f => !f.optional).map(f => f.i);
  const optional = files.map((f, i) => ({ ...f, i })).filter(f => f.optional).map(f => f.i);
  const isOptional = steps.map(t => /^\(opcional\)/i.test(t));
  const requiredSteps = isOptional.filter(o => !o).length;
  let nth = 0;
  return steps.map((_, k) => {
    if (isOptional[k]) return optional;
    nth++;
    return nth === requiredSteps ? required.slice(nth - 1) : required.slice(nth - 1, nth);
  });
}

function crossesScene(content) {
  return { screen: 'crosses', title: content.crosses.b ? 'Qué cruza' : 'Qué hace', text: content.crosses.sentence, data: content.crosses };
}

const exampleScene = (ctrl, content) => ({
  screen: 'example', title: 'Cómo se lee', text: content.example.reading,
  data: { name: controlName(ctrl), ...content.example },
});

function wizardScenes(ctrl, content) {
  const name  = controlName(ctrl);
  const files = controlFiles(ctrl);
  const steps = ctrl.help.how
    .map((text, i) => ({ text, screen: content.screens[i], own: content.stepFiles?.[i], panel: content.stepConfig?.[i] }))
    .filter(s => s.screen);

  const fills = filledByStep(steps.filter(s => s.screen === 'files').map(s => s.text), files);
  const downloads = filledByStep(steps.filter(s => s.screen === 'download').map(s => s.text), files);
  let done = [];
  let nthFiles = 0, nthDownload = 0;
  const scenes = steps.map(({ text, screen, own, panel }) => {
    const data = { name, ...exportData(ctrl, content) };
    if (screen === 'download') {
      const now = downloads[nthDownload++];
      Object.assign(data, { origin: originOf(text), files: own ? own.map(name => ({ name })) : files.filter((f, i) => now.includes(i)) });
    }
    if (screen === 'files') {
      const auto = fills[nthFiles++];
      const now = own ? own.map(n => files.findIndex(f => f.name === n)) : auto;
      Object.assign(data, { files, done: [...done], now });
      done = [...done, ...now];
    }
    if (screen === 'config') Object.assign(data, panel || content.config);
    if (screen === 'result') Object.assign(data, content.example);
    return { screen, title: TITLES[screen], text, data };
  });

  // Entrar al cliente y marcar el control: después de bajar los archivos, antes de cargarlos.
  const at = scenes.findIndex(s => s.screen !== 'download');
  scenes.splice(at === -1 ? scenes.length : at, 0, {
    screen: 'pick', title: 'Elegí el control',
    text: `En la fila del cliente, tocá «Elegir controles» (si no está a la vista, abrí «⋯»). Dejá marcado «${name}» y tocá «Siguiente».`,
    data: { name, files },
  });

  // Lo que ningún paso escrito nombra porque se da por sabido.
  const insertBefore = (screens, scene) => {
    const to = scenes.findIndex(s => screens.includes(s.screen));
    scenes.splice(to === -1 ? scenes.length : to, 0, scene);
  };
  if (files.length && !scenes.some(s => s.screen === 'files')) {
    const required = files.filter(f => !f.optional);
    insertBefore(['config', 'run', 'result', 'export'], {
      screen: 'files', title: TITLES.files,
      text: `En el Paso 2, cargá ${required.map(f => `«${f.name}»`).join(' y ')}.`,
      data: { name, files, done: [], now: files.map((f, i) => i).filter(i => !files[i].optional) },
    });
  }
  // Los que dicen «Ejecutá y descargá» en un solo paso.
  if (!scenes.some(s => ['run', 'result'].includes(s.screen))) {
    insertBefore(['export'], { screen: 'run', title: TITLES.run, text: 'En el Paso 3, elegí el período que estás controlando, porque arranca en el mes que muestra el inicio, y tocá «Ejecutar». Cuando termine, tocá «Ver resultados».', data: { name } });
  }

  // Un panel que cambia el resultado se muestra aunque los pasos escritos no lo nombren.
  if (content.config && !scenes.some(s => s.screen === 'config')) {
    insertBefore(['run', 'result', 'export'], {
      screen: 'config', title: TITLES.config,
      text: `Antes de ejecutar, revisá el panel «${content.config.panel}».`, data: { name, ...content.config },
    });
  }

  const last = scenes.findLastIndex(s => s.screen === 'run' || s.screen === 'result');
  scenes.splice(last === -1 ? scenes.length : last + 1, 0, exampleScene(ctrl, content));

  if (!scenes.some(s => s.screen === 'export')) scenes.push(exportScene(ctrl, content));
  return scenes;
}

const exportData = (ctrl, content) => ({
  output: content.crosses.output,
  menu: ctrl.paquete ? 'Exportar CSV' : content.exportAs || 'Exportar a Excel (.xlsx)',
});

const exportScene = (ctrl, content) => ({
  screen: 'export', title: 'Bajá el resultado',
  text: ctrl.paquete
    ? 'En la solapa «Detalle», elegí la etapa, abrí la tarjeta del control, tocá «Exportar» y elegí «Exportar CSV» o «Copiar la tabla».'
    : 'En la solapa «Detalle», elegí la etapa, abrí la tarjeta del control y tocá el «Exportar» de adentro. El de arriba, «Exportar corrida», baja sólo un resumen.',
  data: { name: controlName(ctrl), ...exportData(ctrl, content) },
});

function packageScenes(ctrl, content, periodFiles) {
  const name = ctrl.label;
  const how  = ctrl.help.how.map((text, i) => ({ text, screen: content.screens[i] }));
  const scenes = [
    { screen: 'request', title: 'Pedí el paquete',
      text: 'En monday, en el tablero «Extracciones Meta4», cargá el cliente, el período, el tipo de liquidación y la versión, y poné el estado en «Pedir».', data: {} },
    { screen: 'openPackage', title: 'Abrí Paquete Meta4',
      text: 'Cuando el pedido quede en «Lista», abrí el menú de tres puntos del cliente y elegí «Paquete Meta4». Si liquida en Axton se llama «Paquete de Axton»: ahí van los reportes que se bajan de Axton.', data: {} },
    { screen: 'dropPackage', title: 'Soltá la carpeta',
      text: 'Soltá la carpeta entera, sin comprimir. La app muestra de qué cliente y período es. Si es de otro cliente no deja correr; si no lo puede confirmar, sólo avisa: fijate vos.', data: {} },
  ];
  if (periodFiles.length) {
    scenes.push({ screen: 'periodFiles', title: 'Sumá el archivo del período',
      text: `Este control necesita un archivo que no viene en el paquete. Cargalo en «Archivos pendientes»: ${periodFiles.join(' y ')}.`,
      data: { files: periodFiles } });
  }
  if (content.config) {
    const own = how.find(s => s.screen === 'config');
    scenes.push({ screen: 'config', title: 'Revisá los parámetros',
      text: own ? own.text : 'Si este cliente liquida distinto de la norma, revisá «Parámetros del cliente» antes de ejecutar.',
      data: { name, ...content.config } });
  }
  scenes.push({ screen: 'runPackage', title: 'Ejecutá el control',
    text: `Ya viene tildado. Dejá «${name}», destildá los que no quieras ejecutar y tocá «Ejecutar».`, data: { name } });
  for (const s of how.filter(h => h.screen === 'result')) {
    scenes.push({ screen: 'result', title: TITLES.result, text: s.text, data: { name, ...content.example } });
  }
  scenes.push(exampleScene(ctrl, content), exportScene(ctrl, content));
  return scenes;
}

/**
 * @param {object} ctrl    - entrada de CONTROL_REGISTRY
 * @param {object} content - su entrada en GUIDE_CONTENT
 * @param {{ periodFiles?: string[] }} [opts] - nombres de los archivos del período que pide un
 *        control del paquete (salen de NECESIDADES en meta4Paquete.js)
 */
export function buildScript(ctrl, content, { periodFiles = [] } = {}) {
  const scenes = [crossesScene(content), ...(ctrl.paquete
    ? packageScenes(ctrl, content, periodFiles)
    : wizardScenes(ctrl, content))];
  return scenes.map((s, i) => ({ id: `${i + 1}-${s.screen}`, ...s }));
}

/** Cuánto dura una escena sin voz: lo que se tarda en leer el subtítulo, con un piso para el dibujo. */
export function sceneMs(scene) {
  const words = scene.text.split(/\s+/).length;
  return Math.max(4200, 1200 + words * 330);
}
