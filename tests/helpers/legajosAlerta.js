// legajosAlerta.js — La regla que cada control del paquete Meta4 por legajo tiene que cumplir: publicar QUIÉNES son
// los legajos que cuenta en `conteos.alertas` (`legajosAlerta`), sin repetidos, con la misma cantidad. De eso depende
// que la pantalla de resultados cuente cada legajo una vez aunque salga en varios controles (paso 4 del plan de uso).
// De paso comprueba que los motivos que junta la pantalla (js/controls/motivos.js) cuenten a los mismos, y que cada
// observación marcada tenga su texto en criollo (js/controls/enCriollo.js): un control que escribe un texto nuevo frena acá.
// Los tests de cada control pasan por acá todas las corridas que arman, así el chequeo no depende de que alguien se acuerde.

const { motivosNoCoinciden } = await import('./motivosCoinciden.js');
const { enCriollo } = await import('../../js/controls/enCriollo.js');
const { resultadoEnAxton } = await import('../../js/controls/axtonPaquete.js');

/** La primera fila marcada que ninguna regla reconoce, como sale del control y como la nombra una corrida de Axton. */
function sinTextoLlano(r) {
  if (r.controlId === 'm4p_netos') return null; // Muestra la liquidación entera, no este texto (D-220).
  const deAxton = resultadoEnAxton(r.controlId, { ...r, error: 'sólo los textos' }, null, r.period);
  for (const [filas, sistema] of [[r.filas, r.sistema || 'meta4'], [deAxton.filas, 'axton']]) {
    const f = (filas || []).find(x => x.alerta && !x.sinComparar && !x.aviso && !enCriollo(r.controlId, x, sistema).conRegla);
    if (f) return `${r.controlId} (${sistema}) marca un caso sin regla en enCriollo.js: "${String(f.obs).slice(0, 160)}"`;
  }
  return null;
}

let revisadas = 0;
export const corridasRevisadas = () => revisadas;

/** Devuelve el problema, o null si el resultado cumple (o no tiene nada que cumplir). */
export function legajosAlertaIncoherente(r) {
  if (!r || r.error || !r.conteos) return null;
  revisadas++;
  const sinTexto = sinTextoLlano(r);
  if (sinTexto) return sinTexto;
  // El 19 cuenta parámetros con vigencia (sociedad + concepto), no legajos: no publica quiénes son.
  if (r.controlId === 'm4p_parametros_vigencia') return r.legajosAlerta === undefined ? null : 'el 19 no cuenta por legajo y no debería publicar legajosAlerta';
  const alertas = r.conteos.alertas;
  const ls = r.legajosAlerta;
  if (alertas === 0 && (ls === undefined || ls.length === 0)) return null;
  if (!Array.isArray(ls)) return `no informa legajosAlerta y cuenta ${alertas} alertas`;
  if (new Set(ls).size !== ls.length) return 'legajosAlerta trae legajos repetidos';
  if (ls.some(l => typeof l !== 'string' || l === '')) return 'legajosAlerta trae claves vacías o que no son texto';
  if (ls.length !== alertas) return `legajosAlerta tiene ${ls.length} legajos y conteos.alertas dice ${alertas}`;
  // No alcanza con la cantidad: cada legajo publicado tiene que tener una fila marcada en el resultado
  // (un conjunto del mismo tamaño con otros legajos pasaría la cuenta y contaría a quien no corresponde).
  const marcados = new Set((r.filas || []).filter(f => f.alerta).map(f => String(f.legajo)));
  const ajeno = ls.find(l => !marcados.has(l));
  if (ajeno !== undefined) return `legajosAlerta trae el legajo "${ajeno}", que no tiene ninguna fila marcada en el resultado`;
  return motivosNoCoinciden(r.controlId, r, { unitsWithDiff: alertas, sinControlar: r.sinControlar });
}
