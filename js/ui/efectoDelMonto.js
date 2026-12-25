// efectoDelMonto.js — Debajo del campo del monto: qué habría marcado la última corrida con ese número (D-162)

import { getControlRuns, getControlRunResults } from '../db.js';
import { efectoDelMonto, usaElMontoDelCliente } from '../controls/efectoDelMonto.js';
import { CONTROL_REGISTRY } from '../controls/registry.js';
import { formatTolerance, normalizeTolerance } from '../controls/tolerance.js';
import { formatAmount } from '../utils/currency.js';
import { periodToLabel } from '../utils/dates.js';

const esc = (str) => String(str ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ent = (n) => Number(n).toLocaleString('es-AR');
const NOMBRE_UNIDAD = { legajo: ['legajo', 'legajos'], cc: ['centro de costo', 'centros de costo'], cuenta: ['cuenta', 'cuentas'] };
const cuantos = (n, unit) => { const [uno, varios] = NOMBRE_UNIDAD[unit] || ['diferencia', 'diferencias']; return `${ent(n)} ${n === 1 ? uno : varios}`; };

/** La última corrida guardada en la que algún control mide con el monto del cliente. */
async function ultimaCorrida(clientCode) {
  for (const run of await getControlRuns(clientCode)) {
    const filas = (await getControlRunResults(run.id)).filter(f => usaElMontoDelCliente(CONTROL_REGISTRY[f.controlId]) && f.results && !f.results.error);
    if (filas.length) return { run, filas };
  }
  return null;
}

/** El texto, separado del campo para poder probarlo. */
export function efectoHtml(corrida, monto) {
  if (!corrida) return '<p class="efecto__que">Todavía no hay una corrida guardada de un control que mida con este monto, así que no se puede mostrar el efecto.</p>';
  const e = efectoDelMonto(corrida.filas, monto);
  const mes = periodToLabel(corrida.run.period), cambian = e.controles.filter(c => c.antes !== c.despues);
  const nuevo = normalizeTolerance(monto);
  const menos = cambian.some(c => c.despues < c.antes);
  return `
    ${e.controles.length ? `
      <p class="efecto__que"><strong>${cambian.length ? `Con ${formatTolerance(monto)}, la última corrida (${esc(mes)}) habría marcado:` : `Con ${formatTolerance(monto)}, la última corrida (${esc(mes)}) habría marcado lo mismo:`}</strong></p>
      <ul class="efecto__lista">${e.controles.map(c => `<li>${esc(c.label)}: <b>${cuantos(c.despues, c.unit)}</b>${c.antes === c.despues ? '' : `, y marcó ${ent(c.antes)}`}</li>`).join('')}</ul>` : ''}
    ${cambian.length || !e.controles.length || nuevo === e.antesCon ? '' : `<p class="efecto__nota">${nuevo > e.antesCon
      ? 'En esa corrida no hay ninguna diferencia tan chica: subir el monto hasta acá no ahorra trabajo.'
      : 'En esa corrida no aparece ninguna diferencia más.'}</p>`}
    ${menos && e.repetida ? `<p class="efecto__nota efecto__nota--ojo">Ojo: ${ent(e.repetida.n)} de los que dejarías de ver tienen la misma diferencia, ${formatAmount(e.repetida.dif)}. Eso no es redondeo: puede ser algo que falta cargar.</p>` : ''}
    ${e.sinContar.length ? `<p class="efecto__nota">${esc(e.sinContar.join(' y '))}: para verlo con otro monto hay que volver a ejecutarlo.</p>` : ''}
    <p class="efecto__nota">Es una cuenta sobre lo ya guardado: esa corrida no se modifica.</p>`;
}

/** Engancha el cuadro a un campo de monto. Se rehace mientras se escribe, sin guardar nada. */
export async function montarEfectoDelMonto(input, host, clientCode) {
  const corrida = await ultimaCorrida(clientCode).catch(() => null);
  const pintar = () => { host.innerHTML = efectoHtml(corrida, input.value); };
  host.classList.add('efecto');
  host.setAttribute('aria-live', 'polite');
  input.addEventListener('input', pintar);
  pintar();
}
