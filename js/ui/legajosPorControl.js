// legajosPorControl.js — Cada legajo con diferencia una sola vez, y en qué controles salió.
//
// Un dato mal cargado hace saltar varios controles juntos. Viendo los cuadraditos en la misma fila se investiga una
// vez y no una por control. Lo que cada control marcó sale de las claves que publica en `summary.resumen.unitKeys`
// (la clave del cliente, no `trim`): acá no se decide quién tiene diferencia.

import { formatAmount } from '../utils/currency.js';
import { sinTildes } from '../utils/texto.js';
import { nombreDeClave } from '../controls/decisiones.js';

const esc = (str) => String(str ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ent = (n) => Number(n).toLocaleString('es-AR');
const mayuscula = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** Cuántas filas se ven de entrada, y de a cuántas se suman después. */
const DE_ENTRADA = 8;
const DE_A = 200;

/**
 * @param {object[]} controlSummaries  los controles de la corrida, como los arma controlsResults.js
 * @param {string|null} unit           la unidad principal de la corrida: un legajo y una cuenta no son la misma cosa
 * @returns {null | { controles: object[], filas: object[], repetidos: number, sinClaves: string[], otros: number, porEmpresa: boolean }}
 *   `controles`: los que marcaron a alguien, uno por columna. `filas`: `{ key, label, marcas: Map(controlId → importe) }`,
 *   primero los que salen en más controles. `porEmpresa`: unos controles dicen la empresa del legajo y otros no. `null` si no hay por lo menos dos controles que cruzar.
 */
export function matrizDeLegajos(controlSummaries, unit) {
  if (!unit) return null;
  const mismos = controlSummaries.filter(c => c.tier !== 'unchecked' && c.tier !== 'info' && c.summary.unit === unit);
  const marcan = mismos.filter(c => (c.summary.unitsWithDiff || 0) > 0);
  const controles = marcan.filter(c => Array.isArray(c.summary.resumen?.unitKeys));
  if (controles.length < 2) return null;

  const porClave = new Map();
  for (const c of controles) {
    for (const u of c.summary.resumen.unitKeys) {
      const f = porClave.get(u.key) || { key: String(u.key), label: null, marcas: new Map(), importe: 0 };
      f.marcas.set(c.row.controlId, u.amount ?? null);
      f.importe += Math.abs(u.amount || 0);
      if (!f.label && u.label) f.label = u.label;
      porClave.set(u.key, f);
    }
  }
  const filas = [...porClave.values()].sort((a, b) => b.marcas.size - a.marcas.size || b.importe - a.importe
    || a.key.localeCompare(b.key, 'es', { numeric: true }));
  return {
    controles, filas,
    repetidos: filas.filter(f => f.marcas.size > 1).length,
    sinClaves: marcan.filter(c => !controles.includes(c)).map(c => c.ctrl.label),
    otros: mismos.length - marcan.length,
    porEmpresa: unit === 'legajo' && filas.some(f => f.key.includes('|')) && filas.some(f => !f.key.includes('|')),
  };
}

/** El motivo en el que cayó un legajo dentro de un control, si ese control los arma. */
export function motivoDe(control, key) {
  // Un centro se marca con el nombre normalizado (o el código, si no tiene nombre) y en los motivos figura «código|nombre».
  const suya = (c) => c.key === key || (control.summary.unit === 'cc'
    && (c.nombre ? sinTildes(c.nombre).trim().replace(/\s+/g, ' ') : String(c.id ?? '').trim().replace(/^0+/, '')) === key);
  const m = control.motivos?.motivos.find(x => x.casos.some(suya));
  return m ? { titulo: m.titulo, otros: m.unidades - 1 } : null;
}

/**
 * @param {HTMLElement} host
 * @param {object} matriz  lo que devuelve `matrizDeLegajos()`
 * @param {object} opts
 * @param {{one:string, many:string}} opts.unidad
 * @param {string} opts.periodo   para el encabezado del panel
 * @param {(controlId:string, key:string) => void} opts.onDetalle
 */
export function renderLegajosPorControl(host, matriz, { unidad, periodo, onDetalle }) {
  const { controles, filas, repetidos, sinClaves, otros, porEmpresa } = matriz;
  // Los que salen en un solo control ya están en la tarjeta de ese control: de entrada se muestran los que se repiten.
  let todos = repetidos === 0;
  let hasta = DE_ENTRADA;
  const conNombre = filas.some(f => f.label);

  function pintar() {
    const lista = todos ? filas : filas.slice(0, repetidos);
    const ver = lista.slice(0, hasta);
    const faltan = lista.length - ver.length;
    host.innerHTML = `
      <section class="rsm-card legxctrl">
        <div class="legxctrl__head">
          <h3 class="rsm-card__title">${esc(`${mayuscula(unidad.many)} por control`)}</h3>
          <div class="legxctrl__chips" role="group" aria-label="Qué ${esc(unidad.many)} mostrar">
            <button type="button" class="legxctrl__chip" data-ver="repetidos" aria-pressed="${!todos}" ${repetidos ? '' : 'disabled'}>En más de un control <b>${ent(repetidos)}</b></button>
            <button type="button" class="legxctrl__chip" data-ver="todos" aria-pressed="${todos}">Todos <b>${ent(filas.length)}</b></button>
          </div>
        </div>
        <div class="legxctrl__scroll" tabindex="0" role="region" aria-label="${esc(`${mayuscula(unidad.many)} con diferencia y en qué controles`)}">
          <table class="legxctrl__tabla">
            <thead><tr><th scope="col">${esc(mayuscula(unidad.one))}</th><th scope="col">Controles</th>${
              controles.map(c => `<th scope="col" class="legxctrl__ctrl">${esc(c.ctrl.label)}</th>`).join('')}</tr></thead>
            <tbody>${ver.map(f => `
              <tr>
                <th scope="row"><button type="button" class="legxctrl__leg" data-legajo="${esc(f.key)}">${esc(nombreDeClave(f.key))}${
                  conNombre && f.label ? ` <span>${f.label}</span>` : ''}</button></th>
                <td class="legxctrl__n">${ent(f.marcas.size)}</td>
                ${controles.map(c => {
                  const si = f.marcas.has(c.row.controlId);
                  return `<td><span class="legxctrl__c${si ? ' legxctrl__c--si' : ''}" title="${esc(`${c.ctrl.label}: ${si ? 'con diferencia' : 'no lo marcó'}`)}"></span><span class="sr-only">${si ? 'Con diferencia' : 'No lo marcó'}</span></td>`;
                }).join('')}
              </tr>`).join('')}
            </tbody>
          </table>
        </div>
        <div class="legxctrl__pie">
          <span class="legxctrl__ley"><span class="legxctrl__c legxctrl__c--si" aria-hidden="true"></span>Con diferencia</span>
          <span class="legxctrl__ley"><span class="legxctrl__c" aria-hidden="true"></span>No lo marcó</span>
          ${faltan > 0 ? `<button type="button" class="btn btn--sm" data-mas>${faltan > DE_A ? `Ver ${ent(DE_A)} más` : `Ver los ${ent(faltan)} que faltan`}</button>` : ''}
        </div>
        <p class="legxctrl__nota">${esc([
          `Un ${unidad.one} en varios controles puede ser un solo dato mal cargado. Tocalo para ver qué marcó cada uno.`,
          otros > 0 ? `${otros === 1 ? 'Hay otro control que no marcó' : `Hay otros ${ent(otros)} controles que no marcaron`} a nadie y no ${otros === 1 ? 'tiene' : 'tienen'} columna.` : '',
          // No se juntan por el número: en dos empresas, el mismo legajo pueden ser dos personas.
          porEmpresa ? 'Hay controles que separan los legajos por empresa y otros que no: la misma persona puede estar en dos renglones.' : '',
          sinClaves.length ? `No informan a quién marcaron: ${sinClaves.join(', ')}.` : '',
        ].filter(Boolean).join(' '))}</p>
      </section>`;
  }

  host.onclick = (e) => {
    const chip = e.target.closest('[data-ver]');
    if (chip) {
      todos = chip.dataset.ver === 'todos'; hasta = DE_ENTRADA; pintar();
      host.querySelector(`[data-ver="${chip.dataset.ver}"]`)?.focus();
      return;
    }
    if (e.target.closest('[data-mas]')) { hasta += DE_A; pintar(); return; }
    const leg = e.target.closest('[data-legajo]');
    if (leg) abrirPanel(filas.find(f => f.key === leg.dataset.legajo));
  };

  function abrirPanel(fila) {
    const dlg = document.createElement('dialog');
    dlg.className = 'leg-panel';
    dlg.setAttribute('aria-labelledby', 'leg-panel-title');
    const marcaron = controles.filter(c => fila.marcas.has(c.row.controlId));
    const no = controles.filter(c => !fila.marcas.has(c.row.controlId));
    dlg.innerHTML = `
      <div class="leg-panel__head">
        <div>
          <h3 id="leg-panel-title">${fila.label || esc(`${mayuscula(unidad.one)} ${nombreDeClave(fila.key)}`)}</h3>
          <p>${esc([fila.label ? `${mayuscula(unidad.one)} ${nombreDeClave(fila.key)}` : '', periodo].filter(Boolean).join(' · '))}</p>
        </div>
        <button type="button" class="btn btn--sm" data-cerrar>Cerrar</button>
      </div>
      <p class="leg-panel__n"><strong>${ent(marcaron.length)} de ${ent(controles.length + otros + sinClaves.length)} controles</strong> con diferencia.</p>
      <ul class="leg-panel__lista">
        ${marcaron.map(c => {
          const importe = fila.marcas.get(c.row.controlId), motivo = motivoDe(c, fila.key);
          return `<li>
            <div class="leg-panel__ctrl"><strong>${esc(c.ctrl.label)}</strong>${importe ? `<span>${esc(formatAmount(importe))}</span>` : ''}</div>
            ${motivo ? `<p>${esc(motivo.titulo)}.${motivo.otros > 0 ? esc(` Lo comparte${motivo.otros === 1 ? ' otro' : `n otros ${ent(motivo.otros)}`}.`) : ''}</p>` : ''}
            <button type="button" class="rsm-link" data-ir="${esc(c.row.controlId)}">Ver en el Detalle →</button>
          </li>`;
        }).join('')}
      </ul>
      ${no.length ? `<p class="leg-panel__no">No lo marcaron: ${esc(no.map(c => c.ctrl.label).join(', '))}.</p>` : ''}`;
    document.body.appendChild(dlg);
    dlg.addEventListener('close', () => dlg.remove());
    dlg.addEventListener('click', (e) => {
      const ir = e.target.closest('[data-ir]');
      // Un click en el dialog mismo (y no en su contenido) es un click en el fondo.
      if (ir || e.target === dlg || e.target.closest('[data-cerrar]')) dlg.close();
      if (ir) onDetalle(ir.dataset.ir, fila.key);
    });
    dlg.showModal();
  }

  pintar();
}
