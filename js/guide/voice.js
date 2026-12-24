// voice.js — La voz de la Guía: la que trae instalada Windows, leída por el navegador.
//
// Se usan sólo voces instaladas en la PC (`localService`). Los navegadores ofrecen además
// voces "en línea" que mandan el texto a un servidor; la app promete que nada sale de la
// máquina, así que ésas no se usan ni cuando son la única en español. Sin voz, la Guía
// sigue con subtítulos.

const synth = () => globalThis.speechSynthesis || null;

/** La voz en español instalada, con preferencia por la argentina y la latinoamericana. */
export function pickVoice(voices) {
  const spanish = (voices || []).filter(v => v.localService && /^es\b/i.test(v.lang));
  const rank = (v) => {
    const lang = v.lang.toLowerCase().replace('_', '-');
    return lang === 'es-ar' ? 0 : lang === 'es-es' ? 2 : 1;
  };
  return spanish.sort((a, b) => rank(a) - rank(b))[0] || null;
}

/** El subtítulo como conviene leerlo: sin comillas ni flechas, y con las siglas dichas enteras. */
export function toSpeech(text) {
  return String(text)
    .replace(/^\(opcional\)\s*/i, 'Opcional: ')
    .replace(/[«»"“”⬇▶📦⋯⊘]/gu, '')
    .replace(/\s*→\s*/g, ', ')
    .replace(/\s−\s/g, ' menos ')
    .replace(/_/g, ' ')
    .replace(/\bMeta4\b|\bM4\b/g, 'Meta 4')
    .replace(/\s\/\s/g, ' o ')
    .replace(/\bCC x Empleado\b/g, 'centro de costo por empleado')
    .replace(/\bCCSS\b/g, 'cargas sociales')
    .replace(/\bCC\b/g, 'centro de costo')
    .replace(/\bCONTA\b/g, 'la contabilidad')
    .replace(/\bvs\b/g, 'contra')
    .replace(/(^|\s)\.(xlsx?|csv)\b/gi, (_, sp, ext) => `${sp}${/csv/i.test(ext) ? 'archivo ce ese uve' : 'Excel'}`)
    .replace(/\s+/g, ' ')
    .trim();
}

/** Las voces se cargan solas un rato después de abrir la página: avisa cuando están. */
export function onVoicesReady(cb) {
  const s = synth();
  if (!s) { cb(null); return () => {}; }
  const tell = () => cb(pickVoice(s.getVoices()));
  tell();
  s.addEventListener?.('voiceschanged', tell);
  return () => s.removeEventListener?.('voiceschanged', tell);
}

/** Lee `text` y llama a `onEnd` al terminar (también si la voz falla: la Guía no se cuelga). */
export function speak(text, voice, onEnd) {
  const s = synth();
  if (!s || !voice) { onEnd(); return; }
  s.cancel();
  const u = new SpeechSynthesisUtterance(toSpeech(text));
  u.voice = voice;
  u.lang  = voice.lang;
  u.onend = onEnd;
  u.onerror = (e) => { if (e.error !== 'canceled' && e.error !== 'interrupted') onEnd(); };
  s.speak(u);
}

export function stopSpeaking() { synth()?.cancel(); }
