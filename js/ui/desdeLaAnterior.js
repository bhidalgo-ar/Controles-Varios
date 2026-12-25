// desdeLaAnterior.js — Qué se arregló desde la última corrida: corregidos, siguen y nuevos.
//
// Corregir y volver a correr es lo que más se repite en un cierre. Lo NUEVO va primero y aparte: es lo que se rompió
// al corregir. Quién cae en cada lista lo decide js/controls/compararCorridas.js; acá sólo se dibuja.
//
// Las etiquetas (`label`) llegan YA ESCAPADAS desde el `summarize` del control; las claves, no.

const esc = (str) => String(str ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ent = (n) => Number(n).toLocaleString('es-AR');
const mayuscula = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** Con varias empresas la clave es «Empresa|legajo»: el mismo número puede ser otra persona. */
const nombreDe = (key) => key.split('|').reverse().join(' · ');

/** Con más cuadraditos que esto el mapa deja de leerse y pesa: quedan las listas. */
const MAX_MAPA = 2500;
const DE_ENTRADA = 12;

const LISTAS = [
  { id: 'nuevos', uno: 'nuevo', varios: 'nuevos', nota: 'Con una diferencia que no estaba en la corrida anterior. Mirá primero acá: puede ser algo que se rompió al corregir.' },
  { id: 'siguen', uno: 'sigue', varios: 'siguen', nota: 'Con diferencia en las dos corridas.' },
  { id: 'salieron', uno: 'ya no se marca', varios: 'ya no se marcan', nota: 'El control ya no los marca, pero la app no puede asegurar que estén corregidos: puede que no vengan en el archivo, que les falte un dato o que hayas aceptado el aviso.' },
  { id: 'corregidos', uno: 'corregido', varios: 'corregidos', nota: 'Con diferencia en la anterior. Hoy se compararon y ninguno pasa el margen.' },
];

/** "Se corrigieron 9, siguen 4 y apareció 1 con una diferencia nueva. Quedan 5 para mirar." */
export function fraseDeCambio(cambio, unidad) {
  const c = cambio.corregidos.length, s = cambio.siguen.length, n = cambio.nuevos.length, x = cambio.salieron.length;
  const parcial = cambio.sinComparar?.length > 0;
  if (!cambio.huboCambio) return `${parcial ? 'En los controles que se pudieron comparar no cambió nada' : 'No cambió nada'}: ${s === 1 ? `sigue el mismo ${unidad.one}` : `siguen los mismos ${ent(s)}`} para mirar.`;
  const bits = [];
  if (c) bits.push(c === 1 ? 'se corrigió 1' : `se corrigieron ${ent(c)}`);
  if (x) bits.push(x === 1 ? '1 ya no se marca' : `${ent(x)} ya no se marcan`);
  if (s) bits.push(s === 1 ? 'sigue 1' : `siguen ${ent(s)}`);
  if (n) bits.push(n === 1 ? 'apareció 1 con una diferencia nueva' : `aparecieron ${ent(n)} con una diferencia nueva`);
  const lista = bits.length > 1 ? `${bits.slice(0, -1).join(', ')} y ${bits.at(-1)}` : bits[0];
  const quedan = s + n;
  const final = quedan === 0 ? 'no queda ninguno marcado' : quedan === 1 ? 'queda 1 para mirar' : `quedan ${ent(quedan)} para mirar`;
  const cierre = parcial ? `En los controles que se pudieron comparar, ${final}` : final;
  return `${mayuscula(lista)}. ${mayuscula(cierre)}.`;
}

/** "1 corregido, 3 siguen" de un control. */
function lineaDeControl(c) {
  const bits = LISTAS.filter(l => c[l.id].length).map(l => `${ent(c[l.id].length)} ${c[l.id].length === 1 ? l.uno : l.varios}`);
  return bits.length ? bits.join(', ') : 'sin diferencias en las dos';
}

/**
 * @param {HTMLElement} host
 * @param {object} cambio  lo que devuelve `compararCorridas()`
 * @param {object} opts
 * @param {{one:string, many:string}} opts.unidad
 * @param {{titulo:string, previaId:number}} opts.previa   cómo se nombra la corrida anterior y a cuál lleva el link
 * @param {string} opts.actual                             cómo se nombra ésta
 * @param {(key:string) => void} opts.onCaso
 */
export function renderDesdeLaAnterior(host, cambio, { unidad, previa, actual, onCaso }) {
  const hay = LISTAS.filter(l => cambio[l.id].length);
  const abiertas = new Set();
  const estadoDe = new Map(hay.flatMap(l => cambio[l.id].map(u => [u.key, l.id])));
  const conMapa = cambio.nomina && cambio.nomina.length <= MAX_MAPA;
  let verAnterior = false;

  const cuadradito = (key) => {
    let e = estadoDe.get(key) || 'bien';
    let texto = { bien: 'sin marcar', ...Object.fromEntries(LISTAS.map(l => [l.id, l.uno])) }[e];
    if (verAnterior) {
      e = cambio.marcadosAntes.has(key) ? 'siguen' : 'bien';
      texto = e === 'siguen' ? 'con diferencia' : 'sin marcar';
    }
    return `<i class="cambio__c cambio__c--${e}" title="${esc(`${nombreDe(key)}: ${texto}`)}"></i>`;
  };

  const mapaHtml = () => `
    <div class="cambio__corridas" role="group" aria-label="Qué corrida mostrar en el mapa">
      <button type="button" class="legxctrl__chip" data-corrida="anterior" aria-pressed="${verAnterior}">${esc(previa.titulo)}</button>
      <button type="button" class="legxctrl__chip" data-corrida="actual" aria-pressed="${!verAnterior}">${esc(actual)}</button>
    </div>
    <div class="cambio__mapa" role="img" aria-label="${esc(`Los ${ent(cambio.nomina.length)} ${unidad.many}, uno por cuadradito. El detalle está en las listas.`)}">${
      cambio.nomina.map(cuadradito).join('')}</div>
    <div class="cambio__ley">
      <span><i class="cambio__c cambio__c--bien"></i>Sin marcar</span>
      ${verAnterior ? '<span><i class="cambio__c cambio__c--siguen"></i>Con diferencia</span>'
        : hay.map(l => `<span><i class="cambio__c cambio__c--${l.id}"></i>${esc(mayuscula(l.varios))}</span>`).join('')}
    </div>`;

  const listaHtml = (l) => {
    const us = cambio[l.id];
    const ver = abiertas.has(l.id) ? us : us.slice(0, DE_ENTRADA);
    return `
      <div class="cambio__lista cambio__lista--${l.id}">
        <h4><i class="cambio__c cambio__c--${l.id}" aria-hidden="true"></i>${ent(us.length)} ${esc(us.length === 1 ? l.uno : l.varios)}</h4>
        <p>${esc(l.nota)}</p>
        <div class="cambio__casos">${ver.map(u => (l.id === 'salieron' || l.id === 'corregidos'
          ? `<span class="cambio__caso">${esc(nombreDe(u.key))}${u.label ? ` <small>${u.label}</small>` : ''}</span>`
          : `<button type="button" class="cambio__caso" data-caso="${esc(u.key)}">${esc(nombreDe(u.key))}${u.label ? ` <small>${u.label}</small>` : ''}</button>`)).join('')}${
          us.length > ver.length ? `<button type="button" class="rsm-link" data-abrir="${l.id}">y ${ent(us.length - ver.length)} más</button>` : ''}</div>
      </div>`;
  };

  function pintar() {
    const varios = cambio.controles.length > 1;
    const avisos = [...new Set(cambio.controles.flatMap(c => c.avisos.map(a => (varios ? `${c.label}: ${a}` : a))))];
    host.innerHTML = `
      <section class="rsm-card cambio">
        <div class="cambio__head">
          <h3 class="rsm-card__title">Qué se arregló desde la última corrida</h3>
          <a class="rsm-link" href="#/control-results/${Number(previa.previaId)}">Abrir la anterior →</a>
        </div>
        <div class="cambio__barra" aria-hidden="true">${hay.map(l =>
          `<span class="cambio__seg cambio__seg--${l.id}" style="flex-grow:${cambio[l.id].length}">${ent(cambio[l.id].length)}</span>`).join('')}</div>
        <p class="cambio__frase"><strong>${esc(fraseDeCambio(cambio, unidad))}</strong> Contra la ${esc(previa.titulo.charAt(0).toLowerCase() + previa.titulo.slice(1))}.</p>
        ${avisos.length ? `<ul class="cambio__avisos">${avisos.map(a => `<li>${esc(a)}</li>`).join('')}</ul>` : ''}
        <div class="cambio__listas">${hay.map(listaHtml).join('')}</div>
        ${varios ? `<details class="cambio__ctrls"><summary>Control por control</summary><ul>${cambio.controles.map(c =>
          `<li><strong>${esc(c.label)}</strong>: ${esc(lineaDeControl(c))}</li>`).join('')}</ul></details>` : ''}
        ${conMapa ? `<div data-mapa>${mapaHtml()}</div>` : ''}
        ${cambio.sinComparar.length ? `<p class="cambio__nota">${esc(`Quedaron afuera de esta comparación y pueden tener algo para mirar: ${cambio.sinComparar.join(', ')}. No están en las dos corridas, no pudieron correr en alguna, son de otra nómina, cuentan otra cosa o no informan a quién marcaron.`)}</p>` : ''}
      </section>`;
  }

  host.onclick = (e) => {
    const corrida = e.target.closest('[data-corrida]');
    if (corrida) {
      verAnterior = corrida.dataset.corrida === 'anterior';
      host.querySelector('[data-mapa]').innerHTML = mapaHtml();
      host.querySelector(`[data-corrida="${corrida.dataset.corrida}"]`)?.focus();
      return;
    }
    const abrir = e.target.closest('[data-abrir]');
    if (abrir) { abiertas.add(abrir.dataset.abrir); pintar(); return; }
    const caso = e.target.closest('[data-caso]');
    if (caso) onCaso(caso.dataset.caso);
  };
  pintar();
}
