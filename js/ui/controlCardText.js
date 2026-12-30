// Qué texto va a la vista en la tarjeta de un control (solapa Detalle) y qué
// queda plegado. Paso 10 del plan de uso del paquete Meta4 (09/12/2026): con el
// paquete de un cliente real, cada tarjeta traía siete u ocho párrafos de
// criterios y listas de conceptos, y la pantalla no se podía leer.
//
// - El titular no repite el nombre del control, que ya está al lado.
// - El titular no repite un aviso que ya sale como aviso debajo.
// - En los controles del paquete, las notas informativas (criterios, listas de
//   conceptos, particularidades del cliente) van plegadas en "Cómo se calculó";
//   los avisos (lo que quedó fuera de la cuenta, lo que no se miró) quedan a la
//   vista. Los demás controles no cambian: sus notas son cortas.
//
// No toca el resumen del control: el Excel y el veredicto siguen leyendo el
// titular completo.

export function controlCardText(ctrl, summary) {
  const insights = Array.isArray(summary?.insights) ? summary.insights : [];
  let headline = String(summary?.headline || '');

  const label = String(ctrl?.label || '').trim();
  if (label && headline.startsWith(`${label}: `)) headline = headline.slice(label.length + 2);

  const plegar = !!ctrl?.paquete;
  const alerts = plegar ? insights.filter(i => i.type !== 'info') : insights;
  const notes = plegar ? insights.filter(i => i.type === 'info') : [];

  for (const i of alerts) {
    const t = String(i.label || '').trim();
    const desde = t ? headline.indexOf(t) : -1;
    if (desde < 0) continue;
    // Sólo si es una oración entera: sacado de adentro deja «2 de 3 . Para revisar: 1 legajo .».
    const antes = headline.slice(0, desde).trimEnd(), despues = headline.slice(desde + t.length);
    const entera = (!antes || /[.:!?]$/.test(antes)) && (/[.!?]$/.test(t) || /^\s*([.!?]|$)/.test(despues));
    if (entera) headline = `${antes} ${/[.!?]$/.test(t) ? despues : despues.replace(/^\s*[.!?]/, '')}`;
  }
  headline = headline.replace(/\s{2,}/g, ' ').trim();
  if (headline) headline = headline.charAt(0).toUpperCase() + headline.slice(1);

  // Lo que no es de un legajo se muestra como un aviso con su respuesta (js/ui/avisosDelControl.js).
  return { headline, alerts: alerts.filter(i => !i.general), notes };
}
