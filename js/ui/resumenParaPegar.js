// resumenParaPegar.js — El mensaje de "¿cómo venimos con este cliente?", listo para pegar (D-138).
//
// No lleva legajos, nombres ni importes, así que NO usa el titular de cada control: varios escriben ahí un importe o un
// legajo. Se arma con conteos. La app no lo manda a ningún lado: lo copia el analista.

import { resumenDeMotivos } from './motivosPanel.js';
import { fraseDeCambio } from './desdeLaAnterior.js';

const ent = (n) => Number(n).toLocaleString('es-AR');

/**
 * @param {object} d
 * @param {string} d.cliente
 * @param {string} d.periodo
 * @param {string} [d.empresa]      la empresa a la que se cortó la corrida, si se cortó
 * @param {boolean} d.revisada
 * @param {{label:string, tier:string, unidad:{one:string,many:string}, total:number|null, conDif:number, motivos:object|null,
 *   sinArchivo?:boolean, sinMovimientos?:boolean}[]} d.controles  `sinArchivo`: el reporte que no se pudo generar
 * @param {object|null} d.cambio    lo que devuelve `compararCorridas`
 * @param {{one:string,many:string}} [d.unidadCambio]
 * @returns {string}
 */
export function textoParaPegar({ cliente, periodo, empresa, revisada, controles, cambio, unidadCambio }) {
  const linea = ({ label, tier, unidad, total, conDif, motivos }) => {
    if (!conDif || !total) return `${label}: ${tier === 'error' ? 'no cierra' : 'quedó algo para revisar'}`;
    const porQue = motivos?.motivos.length ? `, por ${resumenDeMotivos(motivos)}` : '';
    return `${label}: ${ent(conDif)} de ${ent(total)} ${total === 1 ? unidad.one : unidad.many} con diferencia${porQue}`;
  };
  const deTier = (...ts) => controles.filter(c => ts.includes(c.tier));
  const mirar = deTier('error', 'warn');
  const lista = (titulo, cs) => (cs.length ? [`${titulo}: ${cs.map(c => c.label).join(', ')}.`] : []);
  return [
    `${cliente}, ${periodo.charAt(0).toLowerCase()}${periodo.slice(1)}${empresa ? ` (empresa ${empresa})` : ''}`,
    ...mirar.map(c => `${mirar.length > 1 ? '• ' : ''}${linea(c)}.`),
    ...lista('Sin diferencias', deTier('ok')),
    ...lista('Sin controlar', deTier('unchecked')),
    ...lista('Sin movimientos en el mes', deTier('info').filter(c => c.sinMovimientos)),
    ...lista('Archivos generados', deTier('info').filter(c => !c.sinArchivo && !c.sinMovimientos)),
    ...lista('No se pudo generar', deTier('info').filter(c => c.sinArchivo)),
    ...(cambio && ['corregidos', 'salieron', 'siguen', 'nuevos'].some(l => cambio[l].length)
      ? [`Contra la corrida anterior (${unidadCambio.many}): ${fraseDeCambio(cambio, unidadCambio).replace(/^./, c => c.toLowerCase())}`] : []),
    `Estado: ${revisada ? 'revisada' : 'en revisión, todavía no se libera'}.`,
  ].join('\n');
}

/** Lo dibuja plegado en `host`. El texto va por `textContent`: los nombres los escribe el usuario. */
export function renderResumenParaPegar(host, texto) {
  host.innerHTML = `
    <details class="rsm-card pegar">
      <summary>Resumen para pegar en Teams o en un mail</summary>
      <p class="pegar__texto"></p>
      <div class="pegar__pie">
        <button type="button" class="btn btn--secondary btn--sm">Copiar el resumen</button>
        <span role="status">No lleva legajos, nombres ni importes.</span>
      </div>
    </details>`;
  const p = host.querySelector('.pegar__texto'), estado = host.querySelector('[role="status"]');
  p.textContent = texto;
  host.querySelector('button').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(texto);
      estado.textContent = 'Copiado.';
    } catch {
      estado.textContent = 'No se pudo copiar solo: seleccioná el texto y copialo.';
    }
  });
}
