// legajosPorControl.js — Los resultados por legajo: cada uno una sola vez, y en qué controles salió (D-135 y D-235).
//
// Un dato mal cargado hace saltar varios controles juntos: viéndolos en la misma línea se investiga una vez y no una por control.
// Lo que cada control marcó sale de las claves que publica en `summary.resumen.unitKeys` (la clave del cliente, no `trim`): acá
// no se decide quién tiene diferencia.

import { nombreDeClave } from '../controls/decisiones.js';

const esc = (str) => String(str ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ent = (n) => Number(n).toLocaleString('es-AR');
const llano = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

const POR_TANDA = 50;
/** Con menos que éstos no hace falta buscar. */
const CON_BUSCADOR = 9;

/**
 * @param {object[]} controlSummaries  los controles de la corrida, como los arma controlsResults.js
 * @param {string|null} unit           la unidad principal de la corrida: un legajo y una cuenta no son la misma cosa
 * @returns {null | { controles: object[], filas: object[], repetidos: number, sinClaves: string[], otros: number, porEmpresa: boolean }}
 *   `controles`: los que marcaron a alguien, uno por columna. `filas`: `{ key, label, marcas: Map(controlId → importe) }`,
 *   primero los que salen en más controles. `porEmpresa`: unos controles dicen la empresa del legajo y otros no. `null` si ninguno dice a quién marcó.
 */
export function matrizDeLegajos(controlSummaries, unit) {
  if (!unit) return null;
  const mismos = controlSummaries.filter(c => c.tier !== 'unchecked' && c.tier !== 'info' && c.summary.unit === unit);
  const marcan = mismos.filter(c => (c.summary.unitsWithDiff || 0) > 0);
  const controles = marcan.filter(c => Array.isArray(c.summary.resumen?.unitKeys));
  if (!controles.length) return null;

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

/**
 * @param {object} matriz  lo que devuelve `matrizDeLegajos()`
 * @param {object} opts
 * @param {{one:string, many:string}} opts.unidad
 * @param {{varios:boolean, busca:string, tandas:number}} opts.ver  lo elegido: sólo los que salen en más de un control, lo escrito y cuántas tandas se pidieron
 * @param {(controlId:string, key:string) => { persona:string, resuelto:boolean, corregir?:boolean }} opts.comoEsta
 * @param {number} opts.generales  cuántos casos no son de un legajo y por eso no están acá
 */
export function legajosHtml(matriz, { unidad, ver, comoEsta, generales }) {
  const { controles, filas, repetidos, sinClaves, porEmpresa } = matriz;
  const conTodo = filas.map(f => {
    const en = controles.filter(c => f.marcas.has(c.row.controlId)).map(c => ({ id: c.row.controlId, label: c.ctrl.label.replace(/ — Controlar$/, ''), ...comoEsta(c.row.controlId, f.key) }));
    // `label` llega escapado del control; el nombre de la fila, no.
    return { key: f.key, quien: nombreDeClave(f.key), nombre: f.label || esc(en.find(x => x.persona)?.persona ?? ''), en };
  });
  const q = llano(ver.busca);
  const xs = conTodo.filter(f => (!ver.varios || f.en.length > 1) && (!q || llano(f.quien).includes(q) || q.split(/\s+/).every(p => llano(f.nombre).includes(p))));
  const aLaVista = xs.slice(0, POR_TANDA * (1 + ver.tandas));
  const chip = (varios, texto, n) => `<button type="button" class="casos__opcion" data-k="v-${varios}" data-varios="${varios ? 1 : ''}" aria-pressed="${varios === ver.varios}">${texto} <span>${ent(n)}</span></button>`;
  const nota = [
    generales ? `${generales === 1 ? 'Hay 1 caso que no es' : `Hay ${ent(generales)} casos que no son`} de un ${unidad.one}: ${generales === 1 ? 'está' : 'están'} en «Por control».` : '',
    // No se juntan por el número: en dos empresas, el mismo legajo pueden ser dos personas.
    porEmpresa ? 'Hay controles que separan los legajos por empresa y otros que no: la misma persona puede estar en dos renglones.' : '',
    sinClaves.length ? `No informan a quién marcaron: ${sinClaves.join(', ')}.` : '',
  ].filter(Boolean).join(' ');
  return `
    ${repetidos && repetidos < filas.length ? `<div class="tablero__etapas" role="group" aria-label="Qué ${esc(unidad.many)} ver">${chip(false, 'Todos', filas.length)}${chip(true, 'En más de un control', repetidos)}</div>` : ''}
    ${filas.length >= CON_BUSCADOR ? `<div class="tablero__filtros"><label class="casos__filtro">Buscar<input type="search" class="form-input" data-k="l-busca" data-busca-legajo autocomplete="off" value="${esc(ver.busca)}" placeholder="Legajo o nombre"></label></div>` : ''}
    ${xs.length ? `<ul class="tablero__legajos">${aLaVista.map(f => `
      <li><p><strong>${esc(f.quien)}</strong>${f.nombre ? ` <span>${f.nombre}</span>` : ''}</p>
        <div>${f.en.map(x => `<button type="button" class="casos__link${x.resuelto ? ` tablero__hecho${x.corregir ? ' tablero__hecho--corregir' : ''}` : ''}" data-k="lc-${esc(f.key)}-${esc(x.id)}" data-abrir="${esc(x.id)}" data-del-legajo="${esc(f.key)}">${esc(x.label)}${x.resuelto ? `<span class="sr-only"> (${x.corregir ? 'para corregir' : 'resuelto'})</span>` : ''}</button>`).join('')}</div></li>`).join('')}</ul>`
      : '<p class="casos__nada">Nadie coincide con lo que buscaste.</p>'}
    ${xs.length > aLaVista.length ? `<button type="button" class="casos__mas" data-k="l-mas" data-mas-legajos>Ver más (quedan ${ent(xs.length - aLaVista.length)})</button>` : ''}
    ${nota ? `<p class="tablero__pie">${esc(nota)}</p>` : ''}`;
}
