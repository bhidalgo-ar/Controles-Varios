// motivosCoinciden.js — Los motivos (js/controls/motivos.js) leen del resultado guardado las mismas diferencias que
// cuenta el `summarize` de cada control. Este chequeo lo comprueba sobre las corridas que arman los tests del propio
// control: si un control cambia cómo marca una diferencia y su adaptador no se entera, el bloque desaparecería de la
// pantalla sin que nadie lo note, y acá se nota.
const { motivosDe, CONTROLES_CON_MOTIVOS } = await import('../../js/controls/motivos.js');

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
  return enMotivos === summary.unitsWithDiff ? null : `${controlId}: ${enMotivos} en los motivos contra ${summary.unitsWithDiff} del control`;
}
