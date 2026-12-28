// motivosCoinciden.js — Los motivos (js/controls/motivos.js) leen del resultado guardado las mismas diferencias que
// cuenta el `summarize` de cada control. Este chequeo lo comprueba sobre las corridas que arman los tests del propio
// control: si un control cambia cómo marca una diferencia y su adaptador no se entera, el bloque desaparecería de la
// pantalla sin que nadie lo note, y acá se nota.
//
// Y que la solapa «Controles» (js/controls/tablero.js) pida responder esas mismas diferencias, ni una más ni una menos.
globalThis.document ??= { addEventListener: () => {} };   // el tablero usa cómo arma los casos el Detalle, que es de pantalla
const { motivosDe, CONTROLES_CON_MOTIVOS } = await import('../../js/controls/motivos.js');
const { colaDeRevision } = await import('../../js/controls/decisiones.js');
const { filasDelControl, VER } = await import('../../js/controls/tablero.js');

const vistos = new Set();
/** Los controles con motivos que pasaron por acá con al menos una diferencia. */
export const controlesVistos = () => vistos;

/** Devuelve el problema, o null si los motivos cuentan lo mismo que el control (o no hay nada que contar). */
export function motivosNoCoinciden(controlId, results, summary) {
  if (!CONTROLES_CON_MOTIVOS.includes(controlId)) return null;
  if (!(summary?.unitsWithDiff > 0) || summary.sinControlar || summary.status === 'error') return null;
  vistos.add(controlId);
  const m = motivosDe(controlId, results, summary);
  if (!m) return `${controlId}: el control cuenta ${summary.unitsWithDiff} con diferencia y los motivos no llegan al mismo número`;
  const enMotivos = new Set([...m.motivos.flatMap(x => x.casos), ...m.sueltos].map(c => c.key)).size;
  return enMotivos === summary.unitsWithDiff ? tableroNoCoincide(controlId, results, summary, m)
    : `${controlId}: ${enMotivos} en los motivos contra ${summary.unitsWithDiff} del control`;
}

function tableroNoCoincide(controlId, results, summary, motivos) {
  const items = colaDeRevision([{ controlId, label: controlId, tier: 'error', summary: { unit: 'legajo', ...summary }, motivos, aparte: results.fueraDeLegajo || [] }]);
  const { filas, P } = filasDelControl({ controlId, label: controlId, results, summary, items });
  if (VER[controlId] && !P) return `${controlId}: el tablero no pudo leer sus filas`;
  const pide = new Set(items.flatMap(i => i.claves)), muestra = filas.flatMap(x => x.claves), casos = filas.filter(x => x.grupo === 'caso');
  const falta = [...pide].filter(k => !muestra.includes(k));
  if (falta.length) return `${controlId}: el tablero no muestra ${falta.length} de ${pide.size} diferencias`;
  // Dos renglones iguales (dos acreditaciones del mismo importe) son la misma diferencia: se responden juntos.
  const de = new Map();
  for (const x of casos) for (const k of x.claves) de.set(k, new Set(de.get(k)).add(JSON.stringify([x.quien, x.celdas])));
  if ([...de.values()].some(v => v.size > 1)) return `${controlId}: una misma diferencia sale en dos filas distintas del tablero`;
  if (filas.some(x => x.claves.length && x.grupo !== 'caso')) return `${controlId}: una diferencia quedó fuera de «Para resolver»`;
  const muda = casos.find(x => !x.claves.length);
  if (muda) return `${controlId}: el tablero pone para resolver algo que no se puede responder: ${muda.que || muda.detalle}`;
  return null;
}
