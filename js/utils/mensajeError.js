// mensajeError.js — Qué decirle al analista cuando algo falla (D-216).
//
// Los errores de la app ya están escritos para él y pasan tal cual. Los del navegador y los de las librerías
// ("Can't find end of central directory", "x is undefined") no dicen qué hacer: se cambian por una frase que sí, y el
// lugar donde falló queda en la consola. El mensaje técnico no: puede traer adentro un valor del archivo.

const CASOS = [
  [/password|encrypt/i, 'El archivo tiene contraseña. Abrilo en Excel, sacásela y subilo de nuevo.'],
  [/central directory|corrupted|end of data|zip file|unsupported file|bad compressed|unexpected end|truncated|invalid (html|xml|cfb)/i,
    'El archivo llegó cortado o está dañado. Volvé a bajarlo y subilo de nuevo.'],
  [/could not be read|permission|notreadable|a requested file/i, 'El navegador no pudo abrir el archivo. Cerralo si lo tenés abierto en Excel, fijate que siga en la carpeta y elegilo de nuevo.'],
  [/quota|full disk|disk full|no space/i, 'El navegador se quedó sin espacio. Bajá un respaldo desde el Inicio (menú «Datos»), borrá corridas viejas y probá de nuevo.'],
  [/failed to fetch|networkerror|load failed|dynamically imported/i, 'No se pudo bajar una parte de la app. Revisá la conexión a internet, recargá la página y probá de nuevo.'],
];
const POR_NOMBRE = { NotReadableError: 2, NotFoundError: 2, QuotaExceededError: 3 };
const GENERICO = 'Recargá la página y probá de nuevo. Si sigue igual, avisale a quien mantiene la herramienta.';

/** ¿Lo escribió la app? Sus mensajes son `Error` (o una clase propia) y están en castellano. */
const TECNICO = new Set(['TypeError', 'ReferenceError', 'RangeError', 'SyntaxError', 'EvalError', 'URIError', 'DOMException']);
const CASTELLANO = /[áéíóúñ¿¡«»]|\b(el|la|los|las|no|se|una?|del?|que|con|para|falta|hoja|archivo|columna)\b/i;
const esDeLaApp = (err) => !TECNICO.has(err?.name) && !(globalThis.DOMException && err instanceof DOMException)
  && !err?.inner && CASTELLANO.test(err?.message || '');

/** La frase que va en pantalla, con mayúscula y punto final. */
export function mensajeError(err) {
  if (err?.userMessage) return err.userMessage;
  const texto = String(err?.message ?? err ?? '').trim();
  if (texto && esDeLaApp(err instanceof Error ? err : { message: texto })) {
    const frase = texto[0].toUpperCase() + texto.slice(1);
    return /[.!?…]$/.test(frase) ? frase : `${frase}.`;
  }
  const donde = String(err?.stack || '').split('\n').filter(l => /^\s*at |@(https?|file):/.test(l)).join('\n');
  console.error(`[error] ${err?.name || 'Error'}\n${donde}`);
  for (let e = err, i = 0; e && i < 5; e = e.inner || e.cause, i++) {
    if (e.name in POR_NOMBRE) return CASOS[POR_NOMBRE[e.name]][1];
    const caso = CASOS.find(([patron]) => patron.test(String(e.message || '')));
    if (caso) return caso[1];
  }
  return GENERICO;
}

/** Lo mismo para después de «archivo.xlsx: »: empieza en minúscula. */
export function mensajeErrorSeguido(err) {
  const frase = mensajeError(err);
  return /^[A-ZÁÉÍÓÚÑ][a-záéíóúñ ]/.test(frase) ? frase[0].toLowerCase() + frase.slice(1) : frase;
}
