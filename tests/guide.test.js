// guide.test.js — La Guía cubre los controles que hay, y no otros
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/guide.test.js
//   ONLY=marval node --input-type=module < tests/guide.test.js   (una familia sola)
//
// La Guía vive aparte del registry, así que se pueden separar: un control nuevo sin guía,
// una guía de un control borrado, o un `help.how` al que le sumaron un renglón y dejó los
// dibujos corridos. Nada de eso rompe la app; acá se entera CI.

globalThis.document = { addEventListener: () => {}, querySelector: () => null };

import 'fake-indexeddb/auto';
import Dexie from 'dexie';
globalThis.Dexie = Dexie;

const { CONTROL_REGISTRY } = await import('./js/controls/registry.js');
const { GUIDE_CONTENT, SCREENS } = await import('./js/guide/content.js');

let ok = 0, fail = 0;
function assert(desc, val) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc); fail++; }
}

const FAMILY = process.env.ONLY;
const content = FAMILY
  ? Object.values(await import(`./js/guide/content/${FAMILY}.js`))[0]
  : GUIDE_CONTENT;

// ── Cobertura ────────────────────────────────────────────────────────────────
const visible = Object.values(CONTROL_REGISTRY).filter(c => !c.hidden).map(c => c.id);
if (!FAMILY) for (const id of visible) assert(`${id}: tiene guía`, !!GUIDE_CONTENT[id]);

const len = (s) => typeof s === 'string' ? s.trim().length : 0;
const text = (s, max) => len(s) > 0 && len(s) <= max;
const list = (l, min, max, maxLen) => Array.isArray(l) && l.length >= min && l.length <= max && l.every(s => text(s, maxLen));

for (const [id, g] of Object.entries(content)) {
  const ctrl = CONTROL_REGISTRY[id];
  assert(`${id}: el control existe en el registry`, !!ctrl);
  if (!ctrl) continue;
  const x = g.crosses || {};
  assert(`${id}: qué cruza, en una oración corta`, text(x.sentence, 170));
  assert(`${id}: el primer lado del cruce tiene nombre y detalle`, text(x.a?.name, 60) && text(x.a?.detail, 80));
  assert(`${id}: el segundo lado está completo, o es null a propósito`,
    x.b === null || (text(x.b?.name, 60) && text(x.b?.detail, 80)));
  assert(`${id}: dice por qué clave junta`, text(x.key, 40));
  assert(`${id}: entre 1 y 8 cosas que compara`, list(x.compares, 1, 8, 34));
  assert(`${id}: qué archivo arma, o null`, x.output === null || text(x.output, 110));

  assert(`${id}: una pantalla por cada renglón de help.how`, g.screens?.length === ctrl.help.how.length);
  assert(`${id}: las pantallas existen`, (g.screens || []).every(s => s === null || SCREENS.includes(s)));
  assert(`${id}: si un paso es de configuración, dice qué panel`,
    !(g.screens || []).includes('config') || (text(g.config?.panel, 60) && list(g.config?.fields, 1, 4, 48)));

  const e = g.example || {};
  assert(`${id}: el ejemplo tiene título y lectura`, text(e.title, 60) && text(e.reading, 230));
  assert(`${id}: el ejemplo tiene de 3 a 5 columnas`, list(e.columns, 3, 5, 24));
  assert(`${id}: el ejemplo tiene de 3 a 4 filas, del ancho de los encabezados`,
    e.rows?.length >= 3 && e.rows.length <= 4 && e.rows.every(r => r.cells?.length === e.columns.length && r.cells.every(c => text(c, 30))));
  assert(`${id}: alguna fila del ejemplo no está ok`,
    (e.rows || []).every(r => ['ok', 'diff', 'warn'].includes(r.state)) && (e.rows || []).some(r => r.state !== 'ok'));

  assert(`${id}: de 2 a 4 cosas para hacer con una diferencia`, list(g.onDiff, 2, 4, 240));
  assert(`${id}: de 1 a 4 límites`, list(g.limits, 1, 4, 240));
  assert(`${id}: sin guiones largos`, !JSON.stringify({ ...g, stepFiles: null }).includes('—'));
}

if (!FAMILY) {
  // ── Paso a paso ────────────────────────────────────────────────────────────
  const { buildScript, controlFiles } = await import('./js/guide/script.js');
  const { drawScene } = await import('./js/guide/screens.js');
  const { NECESIDADES, ARCHIVOS_PERIODO } = await import('./js/controls/meta4Paquete.js');
  for (const [id, g] of Object.entries(content)) {
    const ctrl = CONTROL_REGISTRY[id];
    const periodFiles = (NECESIDADES[id]?.archivos || []).map(k => ARCHIVOS_PERIODO[k].label);
    const scenes = buildScript(ctrl, g, { periodFiles });
    const names = scenes.map(s => s.screen);
    assert(`${id}: el paso a paso arranca con qué cruza y termina con la descarga`,
      names[0] === 'crosses' && names.at(-1) === 'export' && names.includes('example'));
    assert(`${id}: cada escena tiene título y texto`, scenes.every(s => len(s.title) && len(s.text)));
    // Un movimiento que apunta a algo que el dibujo no tiene no se ve, y nadie se entera.
    const lost = scenes.flatMap(s => {
      const { html, beats } = drawScene(s);
      return beats.filter(([, , t]) => !html.includes(`data-t="${t}"`)).map(b => `${s.id}:${b[2]}`);
    });
    assert(`${id}: todo lo que se mueve está dibujado ${lost.join(' ')}`, lost.length === 0);
    assert(`${id}: el dibujo no muestra datos sin resolver`,
      scenes.every(s => !/undefined|\[object|NaN/.test(drawScene(s).html)));
    const slots = controlFiles(ctrl).map(f => f.name);
    assert(`${id}: stepFiles nombra casilleros que existen`, Object.entries(g.stepFiles || {})
      .every(([i, own]) => g.screens[i] === 'download' || (g.screens[i] === 'files' && own.every(n => slots.includes(n)))));
    assert(`${id}: los nombres de los archivos quedan con los paréntesis cerrados`,
      controlFiles(ctrl).every(f => f.name.split('(').length === f.name.split(')').length && !/opcional/i.test(f.name)));
  }

  // ── Voz ────────────────────────────────────────────────────────────────────
  // Las voces "Online" del navegador mandan el texto a un servidor: no se usan nunca.
  const { pickVoice } = await import('./js/guide/voice.js');
  const online = { lang: 'es-AR', localService: false, name: 'online' };
  const spain  = { lang: 'es-ES', localService: true, name: 'españa' };
  const local  = { lang: 'es-AR', localService: true, name: 'argentina' };
  assert('una voz que no corre en la PC no se elige aunque sea la única', !pickVoice([online]));
  assert('entre las de la PC, primero la de Argentina', pickVoice([online, spain, local]) === local);
  assert('si no hay de Argentina, otra en español', pickVoice([online, spain]) === spain);

  // ── Dudas y buscador ───────────────────────────────────────────────────────
  const { FAQ, FAQ_TOPICS } = await import('./js/guide/faq.js');
  assert('las dudas no repiten id', new Set(FAQ.map(f => f.id)).size === FAQ.length);
  assert('cada duda tiene tema, pregunta y respuesta',
    FAQ.every(f => FAQ_TOPICS[f.topic] && len(f.question) && f.answer.length && f.answer.every(len)));
  assert('todos los temas tienen alguna duda', Object.keys(FAQ_TOPICS).every(t => FAQ.some(f => f.topic === t)));

  const { searchGuide } = await import('./js/guide/guideView.js');
  assert('busca sin acentos ni mayúsculas', searchGuide('ACREDITACION').controls.some(c => c.id === 'm4p_acreditacion'));
  assert('las palabras de relleno no vacían la búsqueda', searchGuide('¿qué cruza el oxbow?').controls.length > 0);
  assert('lo que está en el título va primero', searchGuide('oxbow').controls[0]?.id === 'reporte_oxbow');
  assert('encuentra una duda por su tema', searchGuide('sin comparar').faqs.length > 0);
  assert('lo que no existe no devuelve nada', !searchGuide('xyzzy').controls.length && !searchGuide('xyzzy').faqs.length);
}

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail > 0) process.exit(1);
