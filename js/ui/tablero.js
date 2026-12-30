// tablero.js — La pantalla de resultados: arriba si se puede liberar y, abajo, una lista que va por control o por legajo (D-222 y
// D-235). Al entrar a un control, sus casos en una tabla y, al lado, su planilla completa.
//
// Arriba de la lista va lo que hay que resolver y abajo lo que dio bien, plegado, que también se abre: quien liquida quiere ver qué
// se comparó, no que le digan que está bien. Adentro de un control se eligen filas y se responden juntas.
//
// Qué filas hay y a qué diferencias responde cada una lo decide js/controls/tablero.js. La planilla, el modo revisión y lo que
// cambió desde la corrida anterior los pone js/ui/controlsResults.js en los lugares que devuelve `montarTablero`.

import { filasDelControl, lineaDelControl, totalesDelControl, elegirFilas, respuestasDeFilas, estaResuelta, filasDelLegajo, juntarFilas, cuentaMirada, GRUPOS, ORDENES, VER, SIN_CAUSA } from '../controls/tablero.js';
import { conRespuestaDeFilas, conLoDeAntes, etiquetaDe, nombreDeClave, tituloCorto } from '../controls/decisiones.js';
import { leerRecibo } from '../controls/reciboNetos.js';
import { ETAPAS, etapaDe, temaDe, coincideControl, ordenadosPorEtapa } from '../controls/etapas.js';
import { formatAmount } from '../utils/currency.js';
import { copyRowsToClipboard } from '../utils/exportData.js';
import { mensajeError } from '../utils/mensajeError.js';
import { cuentaHtml, quienEsHtml } from './casosDelPaquete.js';
import { reciboHtml, resumenHtml, comoLoCalculoHtml, sentido } from './reciboNetos.js';
import { avisoHtml, ayudaHtml, RESPUESTAS, comoSeDice } from './avisosDelControl.js';
import { renderHelpPopover } from './helpPopover.js';
import { origenHtml } from './gananciasDelLegajo.js';
import { crucesHtml } from './crucesDelLegajo.js';
import { legajosHtml } from './legajosPorControl.js';
import { showToast } from './toast.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** En un encabezado el mes no se separa de su año. */
const rotulo = (s) => esc(s).replace(/ (\d{4})/g, '\u00a0$1');
const ent = (n) => Number(n).toLocaleString('es-AR');
const plural = (n, uno, muchos) => `${ent(n)} ${n === 1 ? uno : muchos}`;
const May = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** El grupo ya dice que quedó sin controlar: en la línea va sólo por qué. */
export const sinRepetir = (headline) => { const t = String(headline || '').replace(/^Sin controlar: /, ''); return May(t); };

/** Los grupos de `estadoDe`, de lo que frena la liquidación a lo que no compara nada. */
const ESTADOS = ['diferencias', 'sincontrolar', 'cerro', 'sinmovimientos', 'nocompara'];

const POR_TANDA = 50;
/** Con menos filas que éstas no hace falta buscar ni filtrar. */
const CON_FILTROS = 6;
const SIN_FILTROS = { busca: '', tipo: '', concepto: '', desde: '', hasta: '' };
/**
 * @param {HTMLElement} host
 * @param {object} opts
 * @param {object[]} opts.controles  `{ id, label, mira, tier, punto, estado, summary, results, items, unidad:{one,many}, resp, avisos, notas, conPlanilla }`;
 *   `estado` es el grupo de `estadoDe` (diferencias, sincontrolar, cerro, sinmovimientos, nocompara) y `resp`, cómo se leen y guardan respuestas; `mira`, qué compara, en una frase
 * @param {{ tier:string, palabra:string, sinControlar:number, gente:string }} opts.veredicto  lo de arriba (js/ui/veredicto.js)
 * @param {object|null} opts.legajos  la matriz de js/ui/legajosPorControl.js; `null` si no hay ninguno para listar
 * @param {(texto:string) => string} opts.claveDe  la clave de legajo del cliente (D-038)
 * @param {{ texto(): string|null, abierta(): boolean, alternar(): void }} opts.revision  el modo que pregunta de a una
 * @param {(controlId: string|null, lugar: HTMLElement) => void} opts.onPlanilla  qué planilla hay que poner en su lugar
 * @param {(host: HTMLElement, controlId: string) => void} opts.montarAceptables  los avisos que se aceptan, en la pantalla de su control
 * @param {() => void} opts.onRevisada  marca la corrida como revisada, o la vuelve a borrador
 * @param {(tier: string) => void} opts.onColor  el color de la corrida con lo respondido, para la barra de arriba
 * @param {object} [opts.inicial]  lo que devolvió `estado()`: cómo estaba la pantalla
 * @returns {{ pintar(): void, abrir(id: string|null): void, abrirPlanilla(id: string): void, estado(): object, lugares: Record<string, HTMLElement> }}
 */
export function montarTablero(host, { controles: losControles, veredicto, legajos, claveDe, revision, onPlanilla, montarAceptables, onRevisada, onColor, inicial }) {
  // La lista y «Siguiente» van por momento de la nómina: pre nómina, nómina y post nómina (D-228).
  const controles = ordenadosPorEtapa(losControles, c => c.id);
  const E = { abierto: null, vino: null, etapa: '', busca: '', por: 'control', legajo: { varios: false, busca: '', tandas: 0 }, desplegados: new Set(), porControl: new Map(), ...inicial };
  if (!controles.some(c => c.id === E.abierto)) E.abierto = null;
  const datos = new Map();
  const datosDe = (c) => {
    if (!datos.has(c.id)) {
      const d = filasDelControl({ controlId: c.id, label: c.label, results: c.results, summary: c.summary, items: c.items });
      const totales = totalesDelControl(c.id, c.results, c.summary, d.columnas, d.filas);
      datos.set(c.id, { ...d, totales, respondibles: d.filas.filter(x => x.claves.length) });
    }
    return datos.get(c.id);
  };
  const deUno = (id) => {
    if (!E.porControl.has(id)) E.porControl.set(id, { grupo: '', f: { ...SIN_FILTROS, orden: 'dif', alReves: false }, elegidas: new Set(), abiertas: new Set(), cruces: new Map(), tandas: 0, ultima: null });
    return E.porControl.get(id);
  };
  const soloLectura = () => controles[0]?.resp.soloLectura();
  const cuenta = (c) => {
    const { respondibles } = datosDe(c), r = respuestasDeFilas(c.resp.decisiones(), c.id, respondibles);
    const dadas = [...r.values()];
    return { total: respondibles.length, hechas: dadas.filter(estaResuelta).length, corregir: dadas.filter(x => x === 'corregir').length };
  };
  const cuantos = (c, n) => plural(n, c.unidad.one, c.unidad.many);
  const generalesDe = (c) => datosDe(c).filas.filter(x => x.aviso);
  const linea = (c) => lineaDelControl(c.summary, c.unidad, generalesDe(c).map(x => x.aviso.titulo), datosDe(c).dudosos) || c.summary.headline || '';

  // ── Todos los controles ────────────────────────────────────────────────────

  /** Qué se comparó, para una línea que dio bien: los dos totales si es un control en pesos, o a cuántos miró. */
  function evidencia(c) {
    const { totales } = datosDe(c);
    if (totales) return totales.slice(0, 2).map(t => `${t.label}: ${formatAmount(t.valor)}`).join(' · ');
    return linea(c);
  }

  function lineaHtml(c, grupo) {
    const { summary } = c, { total, hechas, corregir } = cuenta(c);
    const conCasos = ['resolver', 'corregir', 'resueltos'].includes(grupo);
    const avisos = c.avisos.length ? ` · ${tituloCorto(c.avisos[0], c.label)}` : '';
    const bajada = conCasos ? linea(c)
      : grupo === 'bien' ? evidencia(c) + avisos : summary.sinMovimientos || sinRepetir(summary.headline);
    const derecha = grupo === 'corregir' ? `<span class="tablero__fin tablero__fin--corregir">${ent(corregir)} para corregir</span>`
      : conCasos ? `<span class="tablero__avance"><span>${ent(hechas)} de ${ent(total)} <small>respondidos</small></span><i aria-hidden="true"><b style="width:${total ? Math.round(hechas / total * 100) : 0}%"></b></i></span>`
      : `<span class="tablero__fin tablero__fin--${grupo}">${{ sincontrolar: 'Sin controlar', mirar: 'Con aviso', bien: 'Dio bien', sinmovimientos: '', reportes: 'Reporte' }[grupo]}</span>`;
    return `<li><button type="button" class="tablero__linea" data-k="c-${esc(c.id)}" data-abrir="${esc(c.id)}">
      <span class="status-dot status-dot--${{ resueltos: 'ok', corregir: 'warn' }[grupo] || c.punto}" aria-hidden="true"></span>
      <span class="tablero__nombre"><strong>${esc(c.label)}</strong><small>${esc(bajada)}</small></span>${derecha}</button></li>`;
  }

  /** En qué grupo de la lista va un control. */
  const grupoDe = (c) => {
    if (c.estado === 'sincontrolar') return 'sincontrolar';
    if (c.estado === 'nocompara') return 'reportes';
    if (c.estado === 'sinmovimientos') return 'sinmovimientos';
    const { total, hechas, corregir } = cuenta(c);
    if (!total) return ['error', 'warn'].includes(c.tier) ? 'mirar' : 'bien';
    return hechas < total ? 'resolver' : corregir ? 'corregir' : 'resueltos';
  };

  /** Los controles con lo respondido hasta ahora. */
  const conGrupo = () => controles.map(c => ({ ...cuenta(c), c, grupo: grupoDe(c) }));

  /**
   * Si se puede liberar, con lo que ya se respondió. Mientras falte resolver manda el color de la corrida; después, lo que queda:
   * un «Lo corrijo» es una tarea en el sistema y no un visto bueno, así que no pone nada en verde (D-235).
   */
  function comoViene(con = conGrupo()) {
    if (soloLectura()) return { tier: con.some(x => x.grupo === 'corregir') ? 'warn' : 'ok', palabra: 'Revisada' };
    const mirar = con.filter(x => x.grupo === 'mirar'), casos = con.some(x => x.total);
    if (!casos || con.some(x => x.grupo === 'resolver') || mirar.some(x => x.c.tier === 'error')) return veredicto;
    if (con.some(x => x.grupo === 'corregir')) return { tier: 'warn', palabra: 'No liberar todavía' };
    if (mirar.length) return { tier: 'warn', palabra: 'Liberar con reparos' };
    return veredicto.sinControlar ? { tier: 'warn', palabra: 'Falta controlar' } : { tier: 'ok', palabra: 'Listo para liberar' };
  }

  function cierreHtml() {
    const con = conGrupo(), contadas = con.filter(x => x.grupo !== 'sincontrolar'), suma = (k) => contadas.reduce((s, x) => s + x[k], 0);
    const casos = suma('total'), hechas = suma('hechas'), corregir = suma('corregir'), falta = casos - hechas;
    const hay = (g) => con.some(x => x.grupo === g), revisada = soloLectura(), deAUno = revision.texto(), v = comoViene(con);
    const en = (g) => ` en ${plural(con.filter(x => x.grupo === g).length, 'control', 'controles')}`;
    const titulo = falta ? `${falta === 1 ? 'Falta resolver 1 caso' : `Faltan resolver ${ent(falta)} casos`}${en('resolver')}`
      : corregir ? `${corregir === 1 ? 'Falta corregir 1 caso' : `Faltan corregir ${ent(corregir)} casos`}${en('corregir')}`
        : casos ? 'Todos los casos están resueltos' : hay('mirar') ? 'Hay avisos para mirar' : hay('bien') ? 'Ningún control encontró diferencias' : hay('sincontrolar') ? 'Nada para resolver' : 'No hay diferencias para resolver';
    const bajada = [falta ? `${ent(hechas)} de ${ent(casos)} respondidos` : corregir && !revisada && `${corregir === 1 ? 'Corregilo' : 'Corregilos'} en el sistema y volvé a ejecutar`,
      falta && corregir && `${ent(corregir)} para corregir`, veredicto.gente];
    return `
      <header class="tablero__cierre">
        <div><p class="tablero__veredicto tablero__veredicto--${v.tier}">${v.palabra}</p>
          <h2>${titulo}</h2>
          <p>${esc(bajada.filter(Boolean).join(' · '))}</p></div>
        <div class="tablero__botones">
          ${deAUno ? `<button type="button" class="rsm-btn rsm-btn--ghost" data-k="revisar" data-revisar aria-expanded="${revision.abierta()}">${esc(deAUno)}</button>` : ''}
          <button type="button" class="rsm-btn rsm-btn--${!falta && !corregir && !revisada ? 'primary' : 'ghost'}" data-k="revisada" data-revisada>${revisada ? 'Volver a borrador' : 'Marcar como revisada'}</button></div>
        ${tiraHtml(con)}
      </header>`;
  }

  /**
   * Un cuadro por control, en el orden de la lista: el número es lo que falta resolver ahí, o corregir. Los cuadros no cambian de
   * lugar al responder, se ponen verdes. Con un solo control, o si ninguno compara, no dice nada que no esté al lado.
   */
  function tiraHtml(con) {
    if (con.length < 2 || con.every(x => ['reportes', 'sinmovimientos'].includes(x.grupo))) return '';
    const colorDe = (x) => ({ resueltos: 'ok', corregir: 'warn' }[x.grupo] || (['reportes', 'sinmovimientos'].includes(x.grupo) ? 'neutral' : x.c.punto));
    const peso = (x) => ESTADOS.indexOf(x.c.estado) + (x.c.estado === 'diferencias' && !x.total ? 0.5 : 0);
    const dice = { mirar: 'con avisos', resueltos: 'todo resuelto', bien: 'dio bien', sincontrolar: 'sin controlar', sinmovimientos: 'sin movimientos en el mes', reportes: 'sólo genera un reporte' };
    const cuadros = [...con].sort((a, b) => peso(a) - peso(b)).map(x => {
      const falta = x.total - x.hechas, texto = `${x.c.label}: ${x.grupo === 'resolver' ? `${ent(falta)} sin resolver` : x.grupo === 'corregir' ? `${ent(x.corregir)} para corregir` : dice[x.grupo]}`;
      return `<button type="button" class="tira__c tira__c--${colorDe(x)}" data-k="t-${esc(x.c.id)}" data-cuadro="${esc(x.c.id)}" title="${esc(texto)}" aria-label="${esc(texto)}">${x.grupo === 'resolver' ? ent(falta) : x.grupo === 'corregir' ? ent(x.corregir) : colorDe(x) === 'ok' ? '✓' : ''}</button>`;
    });
    const de = (g, si = () => true) => con.filter(x => [g].flat().includes(x.grupo) && si(x)).length, aviso = (x) => x.c.punto === 'warn', piden = ['resolver', 'mirar'];
    const claves = [['error', de(piden, x => !aviso(x)), 'con diferencias'], ['warn', de(piden, aviso), 'con avisos'], ['warn', de('corregir'), 'para corregir'], ['unchecked', de('sincontrolar'), 'sin controlar'], ['ok', de('resueltos'), 'resueltos', 'resuelto'], ['ok', de('bien'), 'dieron bien', 'dio bien'],
      ['neutral', de('sinmovimientos'), 'sin movimientos'], ['neutral', de('reportes'), 'sólo reporte']].filter(([, n]) => n);
    return `<div class="tira"><div class="tira__cs" role="group" aria-label="Estado de los controles">${cuadros.join('')}</div>
      <ul>${claves.map(([t, n, que, uno]) => `<li class="tira__clave tira__clave--${t}">${plural(n, uno || que, que)}</li>`).join('')}</ul></div>`;
  }

  /** Lo que marcó un control en un legajo: su nombre, si ya se respondió todo y si algo quedó para corregir. */
  function delLegajo(controlId, key) {
    const c = controles.find(x => x.id === controlId), igual = (s) => { const [n, ...resto] = String(s).split(' · '); return [claveDe(n), ...resto].join(' · '); };
    const quien = igual(nombreDeClave(key)), suyas = datosDe(c).respondibles.filter(x => (Array.isArray(x.casos) && x.casos.some(k => k.key === key)) || igual(x.quien) === quien);
    const r = respuestasDeFilas(c.resp.decisiones(), c.id, suyas);
    return { c, suyas, persona: suyas.find(x => x.persona)?.persona || '', resuelto: suyas.length > 0 && suyas.every(x => estaResuelta(r.get(x.n))), corregir: suyas.some(x => r.get(x.n) === 'corregir') };
  }

  const porLegajo = () => E.por === 'legajo' && !!legajos;
  const selectorHtml = () => (legajos ? `<div class="tablero__etapas" role="group" aria-label="Cómo ver la lista">${[['control', 'Por control'], ['legajo', 'Por legajo']].map(([id, t]) =>
    `<button type="button" class="casos__opcion" data-k="por-${id}" data-por="${id}" aria-pressed="${porLegajo() === (id === 'legajo')}">${t}</button>`).join('')}</div>` : '');

  function listaHtml() {
    if (porLegajo()) {
      return `${selectorHtml()}${legajosHtml(legajos, { unidad: legajos.controles.map(c => controles.find(x => x.id === c.row.controlId).unidad)[0], ver: E.legajo, comoEsta: delLegajo,
        generales: controles.reduce((s, c) => s + (c.estado === 'sincontrolar' ? 0 : generalesDe(c).filter(x => x.claves.length).length), 0) })}${paraCorregirHtml()}`;
    }
    const buscado = E.busca.trim();
    const deEtapa = (c) => (buscado ? coincideControl(buscado, c) : !E.etapa || etapaDe(c.id) === E.etapa);
    const con = controles.map(c => ({ c, grupo: grupoDe(c) }));
    const etapas = ETAPAS.map(e => ({ ...e, suyos: con.filter(x => etapaDe(x.c.id) === e.id) })).filter(e => e.suyos.length);
    const filtro = ({ id, nombre, suyos }) => `<button type="button" class="casos__opcion" data-k="e-${id}" data-etapa-tablero="${id}" aria-pressed="${!buscado && id === E.etapa}">${esc(nombre)} <span>${ent(suyos.length)}</span></button>`;
    const xsDe = (id) => con.filter(x => x.grupo === id && deEtapa(x.c));
    const unico = new Set(con.filter(x => deEtapa(x.c)).map(x => x.grupo)).size === 1;
    /** Lo que no pide nada va plegado: el ojo tiene que ir a lo que falta. Si es lo único que hay, se muestra abierto. */
    const seccion = (id, tit, plegado = false) => {
      const xs = xsDe(id), cabeza = `${tit} <span>${ent(xs.length)}</span>`, lista = `<ul>${xs.map(x => lineaHtml(x.c, id)).join('')}</ul>`;
      if (!xs.length) return '';
      return plegado ? `<details class="tablero__grupo" data-pliegue="${id}"${unico || buscado || E.desplegados.has(id) ? ' open' : ''}><summary>${cabeza}</summary>${lista}</details>`
        : `<section class="tablero__grupo"><h3>${cabeza}</h3>${lista}</section>`;
    };
    const buscador = controles.length >= CON_FILTROS || buscado ? `<input type="search" class="form-input tablero__buscar" data-k="b-control" data-busca-control autocomplete="off" aria-label="Buscar un control" placeholder="Buscar un control" value="${esc(E.busca)}">` : '';
    return `
      ${selectorHtml()}
      <div class="tablero__barra">${etapas.length > 1 ? `<div class="tablero__etapas" role="group" aria-label="Etapa">
        ${[{ id: '', nombre: 'Todos', suyos: con }, ...etapas].map(filtro).join('')}</div>` : ''}${buscador}</div>
      ${con.some(x => deEtapa(x.c)) ? '' : '<p class="casos__nada" role="status">Ningún control de esta corrida se llama así.</p>'}
      ${seccion('resolver', 'Para resolver')}${seccion('mirar', 'Con avisos')}${seccion('sincontrolar', 'No se pudieron controlar')}${seccion('corregir', 'Para corregir')}${seccion('resueltos', 'Ya resueltos')}${seccion('bien', 'Dieron bien', true)}${seccion('sinmovimientos', 'Sin movimientos en el mes', true)}${seccion('reportes', 'Sólo reportes', true)}
      ${paraCorregirHtml()}`;
  }

  /** Lo que se respondió «Lo corrijo», de todos los controles: es la lista con la que se va al sistema. */
  const paraCorregir = () => controles.flatMap(c => {
    const { respondibles } = datosDe(c), r = respuestasDeFilas(c.resp.decisiones(), c.id, respondibles);
    return respondibles.filter(x => r.get(x.n) === 'corregir').map(x => [c.label, x.aviso ? '' : x.quien, x.persona, x.conceptos.join(', '), [x.que, x.detalle].filter(Boolean).join('. ')]);
  });
  function paraCorregirHtml() {
    const xs = paraCorregir();
    if (!xs.length) return '';
    return `<details class="tablero__corregir"${E.corregirAbierto ? ' open' : ''}><summary>Lo que vas a corregir <span>${ent(xs.length)}</span></summary>
      <p><button type="button" class="btn btn--secondary btn--sm" data-k="copiar" data-copiar>Copiar la lista</button></p>
      <table class="casos__tabla"><thead><tr><th scope="col">Control</th><th scope="col">Legajo</th><th scope="col">Qué pasó</th></tr></thead>
      <tbody>${xs.map(([ctrl, quien, persona, concepto, que]) => `<tr><th scope="row">${esc(ctrl)}</th><td data-th="Legajo">${esc([quien, persona].filter(Boolean).join(' '))}</td><td data-th="Qué pasó">${esc([concepto, que].filter(Boolean).join(': '))}</td></tr>`).join('')}</tbody></table></details>`;
  }

  // ── Un control ─────────────────────────────────────────────────────────────

  /** Qué compara el control, detrás del «?»: quien ya lo conoce no lo lee cada vez (D-231). */
  function montarAyuda(donde, c) {
    renderHelpPopover(donde, { label: 'Qué compara', bodyHtml: ayudaHtml(c.id, c.mira, c.notas) });
  }

  /** Las filas de cada pestaña de adentro, con lo respondido hasta ahora. */
  function gruposDe(c) {
    const { filas } = datosDe(c), r = respuestasDeFilas(c.resp.decisiones(), c.id, filas);
    const casos = filas.filter(x => x.grupo === 'caso' && !x.aviso);
    const falta = casos.filter(x => !estaResuelta(r.get(x.n)));
    return { r, falta, resueltos: casos.filter(x => estaResuelta(r.get(x.n))), bien: filas.filter(x => x.grupo === 'bien'), aviso: filas.filter(x => x.grupo === 'aviso') };
  }
  const NOMBRES = { falta: GRUPOS.caso, resueltos: 'Respondidos', bien: GRUPOS.bien, aviso: GRUPOS.aviso };
  const grupoALaVista = (g, elegido) => (g[elegido]?.length ? elegido : ['falta', 'resueltos', 'bien', 'aviso'].find(k => g[k].length) || 'falta');

  /** El próximo de la lista al que le falta algo; después del último, vuelve al primero. */
  const siguiente = (c) => {
    const desde = controles.indexOf(c);
    return [...controles.slice(desde + 1), ...controles.slice(0, desde)].find(x => {
      if (SIN_CUENTA.includes(x.estado)) return false;
      const { total, hechas } = cuenta(x);
      return hechas < total;
    }) || null;
  };

  function fraseDelControl(c) {
    const { summary } = c, total = summary.unitsTotal, { dudosos, filas } = datosDe(c);
    if (summary.sinMovimientos) return summary.sinMovimientos;
    if (c.estado === 'sincontrolar' || total == null || (total === 0 && !generalesDe(c).length)) return summary.headline || '';
    // Si las pestañas de abajo ya cuentan a todos, no se dice dos veces.
    const porGrupo = Object.values(gruposDe(c)).filter(xs => Array.isArray(xs) && xs.length).map(xs => xs.length);
    if (porGrupo.length > 1 && porGrupo.reduce((s, x) => s + x, 0) === total) return '';
    // Con dos novedades, un legajo son dos renglones: sin decirlo, los números de las pestañas parecen no cerrar.
    const bien = filas.filter(x => x.grupo === 'bien').length, varios = porGrupo.length < 2 && bien > total - (summary.unitsWithDiff || 0) - dudosos ? ` · ${ent(bien)} renglones` : '';
    const frase = lineaDelControl(summary, c.unidad, [], dudosos);
    return frase && frase + varios;
  }

  function filtrosHtml(c, xs, f) {
    const tipos = [...new Set(xs.map(x => x.tipo))].sort((a, b) => a.localeCompare(b, 'es'));
    const conceptos = [...new Set(xs.flatMap(x => x.conceptos))].sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
    const lista = (campo, rotulo, todos, ops) => (ops.length > 1 || f[campo] ? `<label class="casos__filtro">${rotulo}<select class="form-select" data-k="f-${campo}" data-f="${campo}">
      <option value="">${todos}</option>${ops.map(o => `<option value="${esc(o)}"${o === f[campo] ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select></label>` : '');
    const legajo = c.unidad.one === 'legajo';
    return `<div class="tablero__filtros">
      <label class="casos__filtro">Buscar<input type="search" class="form-input" data-k="f-busca" data-f="busca" autocomplete="off" value="${esc(f.busca)}" placeholder="${legajo ? 'Legajo o nombre' : May(c.unidad.one)}"></label>
      ${lista('concepto', 'Novedad o concepto', 'Todos', conceptos)}${lista('tipo', 'Qué pasó', 'Todo', tipos)}
      ${legajo ? `<div class="casos__filtro tablero__rango" role="group" aria-label="Del legajo al legajo"><span>Del legajo</span><input type="text" inputmode="numeric" class="form-input" data-k="f-desde" data-f="desde" aria-label="Desde el legajo" value="${esc(f.desde)}">
        <span>al</span><input type="text" inputmode="numeric" class="form-input" data-k="f-hasta" data-f="hasta" aria-label="Hasta el legajo" value="${esc(f.hasta)}"></div>` : ''}
      <label class="casos__filtro tablero__ordenar">Ordenar por<select class="form-select" data-k="f-orden" data-f="orden">
        ${Object.entries(ORDENES).filter(([k]) => k !== 'concepto' || conceptos.length).map(([k, t]) => `<option value="${k}"${k === f.orden ? ' selected' : ''}>${k === 'legajo' ? May(c.unidad.one) : t}</option>`).join('')}</select></label>
    </div>`;
  }

  /** La cuenta de uno que dio bien: un renglón por cosa que se comparó. */
  const miradaHtml = ({ columnas, filas }) => `<table class="liq"><thead><tr>${columnas.map((t, i) => `<th scope="col"${i ? ' class="num"' : ''}>${esc(t)}</th>`).join('')}</tr></thead>
    <tbody>${filas.map(([que, ...vs]) => `<tr><th scope="row">${esc(que)}</th>${vs.map((v, i) => `<td class="num" data-th="${esc(columnas[i + 1])}">${esc(v || '—')}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

  function cuentaDe(c, x) {
    const { P } = datosDe(c);
    // Acá los dos botones van con su nombre corto.
    const hacer = x.hacer ? `<p class="tablero__hacer">${esc(x.hacer.replace(`«${etiquetaDe('bien')}»`, `«${RESPUESTAS.bien}»`))}</p>` : '';
    if (x.cuenta) return miradaHtml(x.cuenta);
    if (x.partes) return delLegajoHtml(c, x);
    if (x.fila) {
      const recibo = c.id === 'm4p_netos' && !x.fila.f.dice ? leerRecibo(x.fila.f, c.results) : null;
      if (!recibo) return hacer + cuentaHtml(P, x.fila);
      // En la lista de los que dieron bien va sólo el título: los conceptos se leen al abrirlo.
      return (x.resumen && x.grupo !== 'caso' ? resumenHtml(x.resumen, { titulo: false }) : '') + reciboHtml(recibo) + comoLoCalculoHtml(x.fila.f.obs);
    }
    return !c.conPlanilla ? hacer : `${hacer}<button type="button" class="casos__link" data-grupo="planilla">Ver la cuenta en la planilla completa</button>`;
  }

  /** Varios renglones del mismo legajo: una sola tabla, y arriba una vez lo que dicen todos. */
  function juntasHtml(o, xs, opts) {
    const { comun, columnas, filas } = juntarFilas(o.id, datosDe(o), xs, opts), mezcla = filas.some(f => f.bien) && !filas.every(f => f.bien);
    return `${comun.map((t, i) => (i ? `<p>${esc(t)}</p>` : `<p><strong>${esc(t)}</strong></p>`)).join('')}
      <table class="liq"><thead><tr>${columnas.map(k => `<th scope="col"${k.num ? ' class="num"' : ''}>${rotulo(k.label)}</th>`).join('')}</tr></thead>
      <tbody>${filas.map(({ bien, celdas }) => `<tr${bien && mezcla ? ' class="liq__igual"' : ''}>${celdas.map((v, i) => (i ? `<td${columnas[i].num ? ' class="num"' : ''} data-th="${esc(columnas[i].label)}">${esc(v || '—')}</td>` : `<th scope="row">${esc(v || '—')}</th>`)).join('')}</tr>`).join('')}</tbody></table>`;
  }

  /** El legajo entero: sus renglones y, si la corrida lo guardó, de qué liquidaciones y conceptos sale el cambio (D-244). */
  function delLegajoHtml(c, x) {
    const d = c.results.detalle?.[x.fila.f.legajo], todo = juntasHtml(c, x.partes, { causas: x.causas, detalle: d, period: c.results.period });
    return d ? `<div class="liq-ancho"><div class="liq-dos"><div>${todo}</div>${origenHtml(d, c.results.period)}</div></div>` : `${todo}<p class="tablero__pie">Es una corrida de antes: volvé a ejecutarla para ver las liquidaciones y los conceptos.</p>`;
  }

  /** Qué dio ese legajo en los demás controles de la corrida, sin salir del caso (D-238). */
  function crucesDe(c, x) {
    if (c.unidad.one !== 'legajo' || x.aviso || !x.quien) return '';
    const elegido = deUno(c.id).cruces.get(x.n);
    const otros = controles.filter(o => o !== c && o.unidad.one === 'legajo').map(o => {
      const suyas = filasDelLegajo(datosDe(o).filas, { quien: x.quien, sociedad: x.fila?.f.sociedad }, claveDe);
      if (!suyas.length) return null;
      const r = respuestasDeFilas(o.resp.decisiones(), o.id, suyas), casos = suyas.filter(y => y.grupo === 'caso');
      const punto = casos.some(y => !estaResuelta(r.get(y.n))) ? o.punto : casos.some(y => r.get(y.n) === 'corregir') || (!casos.length && suyas.some(y => y.grupo === 'aviso')) ? 'warn' : 'ok';
      const declarado = suyas.some(y => y.cuenta) ? null : o.results.declarado?.[suyas[0].fila?.f.legajo];
      const sueltas = suyas.filter(y => !y.cuenta && !y.resumen && !y.aviso && !y.partes);
      return { id: o.id, label: o.label, tema: temaDe(o.id), punto,
        adentro: o.id !== elegido ? null : (sueltas.length > 1 ? juntasHtml(o, sueltas) : '') + suyas.filter(y => sueltas.length < 2 || !sueltas.includes(y)).map(y => {
          if (y.partes) return cuentaDe(o, y);
          const que = y.resumen ? y.resumen.titulo : [y.que, y.detalle].filter(Boolean).join('. ');
          return `<p><strong>${esc(que)}</strong></p>${y.cuenta || y.fila ? cuentaDe(o, y) : ''}`;
        }).join('') + (declarado ? `<p><strong>Todo lo que declaró</strong></p>${miradaHtml(cuentaMirada(declarado, o.results.columnasMiradas))}` : '') };
    }).filter(Boolean);
    // El F.572 no viene en el paquete: si nadie subió el ZIP, se dice acá, que es donde se lo busca.
    const sinF572 = controles.some(o => temaDe(o.id) === 'Ganancias') && !controles.some(o => o.id === 'm4p_siradig' && o.estado !== 'sincontrolar');
    return crucesHtml(otros, { n: x.n, quien: [x.quien, x.persona].filter(Boolean).join(' '), elegido, nota: sinF572 ? 'Lo que declaró en el F.572 no está en esta corrida: falta subir el ZIP de ARCA.' : '' });
  }

  /** Los controles donde cada legajo es una fila se pueden leer también por problema. */
  const agrupable = (c) => !!VER[c.id]?.porLegajo && datosDe(c).filas.some(x => x.partes);
  /** Si ya se había respondido una parte de sus renglones, se dice: al responder el legajo vale lo nuevo para todos. */
  function dadas(c, x) {
    if (!x.partes) return '';
    const r = respuestasDeFilas(c.resp.decisiones(), c.id, x.partes.map((p, n) => ({ ...p, n }))), n = [...r.values()].filter(estaResuelta).length;
    return n && n < x.partes.length ? `<small>${ent(n)} de ${ent(x.partes.length)} renglones ya respondidos</small>` : '';
  }

  function tablaHtml(c, xs, g, cual, U) {
    const solo = soloLectura();
    // Una columna que no trae nada en ninguna de estas filas no se dibuja.
    const columnas = datosDe(c).columnas.map((k, i) => ({ ...k, i })).filter(k => xs.some(x => x.celdas[k.i]));
    const responde = (cual === 'falta' || cual === 'resueltos') && !solo, conRespuesta = cual === 'resueltos';
    // En la Variación de netos el concepto ya está en el resumen: la columna diría lo mismo dos veces.
    const conConcepto = xs.some(x => x.conceptos.length && !x.resumen);
    const orden = (id, texto, clase = '') => `<th scope="col"${clase}${U.f.orden === id ? ` aria-sort="${(id === 'dif') === U.f.alReves ? 'ascending' : 'descending'}"` : ''}><button type="button" class="tablero__orden" data-k="o-${id}" data-orden="${id}">${rotulo(texto)}</button></th>`;
    const ultima = datosDe(c).columnas.length - 1;
    const porProblema = agrupable(c) && U.agrupa === 'problema', cuantas = (t) => xs.filter(x => x.tipo === t).length;
    // Primero lo que no tiene causa; después, el problema que toca a más.
    const enOrden = porProblema ? [...xs].sort((a, b) => (b.tipo === SIN_CAUSA) - (a.tipo === SIN_CAUSA) || cuantas(b.tipo) - cuantas(a.tipo) || a.tipo.localeCompare(b.tipo, 'es')) : xs;
    const aLaVista = enOrden.slice(0, POR_TANDA * (1 + U.tandas));
    const ancho = 2 + responde + conConcepto + columnas.length + (responde || conRespuesta);
    const cabeza = (t) => {
      const suyas = xs.filter(x => x.tipo === t && x.claves.length), n = suyas.filter(x => U.elegidas.has(x.n)).length;
      return `<tbody class="tablero__problema"><tr>${responde ? `<td class="tablero__tilde"><input type="checkbox" data-k="p-${esc(t)}" data-elegir-problema="${esc(t)}" aria-label="Elegir todos: ${esc(t)}"${n && n === suyas.length ? ' checked' : ''}${n && n < suyas.length ? ' data-parcial' : ''}></td>` : ''}
        <th scope="rowgroup" colspan="${ancho - responde}">${esc(t)} <span>${cuantos(c, cuantas(t))}</span></th></tr></tbody>`;
    };
    const fila = (x) => {
      const abierta = U.abiertas.has(x.n), r = g.r.get(x.n);
      // El porqué va en su propio renglón, a lo ancho de los importes: así cada causa entra en una línea.
      const porQue = x.resumen && x.grupo === 'caso' ? resumenHtml(x.resumen, { titulo: false }) : '', alto = porQue.trim() ? ' rowspan="2"' : '';
      return `<tbody class="tablero__caso${U.elegidas.has(x.n) ? ' tablero__elegida' : ''}"><tr>
        ${responde ? `<td class="tablero__tilde"${alto}>${x.claves.length ? `<input type="checkbox" data-k="t-${x.n}" data-elegir="${x.n}" aria-label="Elegir ${esc(x.quien)}"${U.elegidas.has(x.n) ? ' checked' : ''}>` : ''}</td>` : ''}
        <th scope="row"${alto}><button type="button" class="casos__legajo" data-k="a-${x.n}" data-abre="${x.n}" aria-expanded="${abierta}"><span class="casos__num">${esc(x.quien)}</span>${quienEsHtml(x)}</button></th>
        ${conConcepto ? `<td data-th="Concepto">${esc(x.partes?.length > 3 ? `${x.conceptos.slice(0, 2).join(', ')} y ${x.conceptos.length - 2} más` : x.conceptos.join(', ') || '—')}</td>` : ''}
        <td data-th="Qué pasó" class="tablero__que">${x.resumen ? (x.grupo === 'caso' ? `<strong>${esc(x.resumen.titulo)}</strong>` : esc(x.resumen.titulo))
          : `${x.que ? `<strong>${esc(x.que)}</strong>` : ''}${x.detalle ? `<span>${esc(x.detalle)}</span>` : ''}`}${dadas(c, x)}</td>
        ${columnas.map(k => `<td class="${k.num ? 'num' : ''}${k.i === ultima ? ` liq__dif${/^[+-]/.test(x.celdas[k.i]) ? sentido(x.dif) : ''}` : ''}" data-th="${esc(k.label)}">${esc(x.celdas[k.i] || '—')}</td>`).join('')}
        ${responde ? `<td class="tablero__resp" data-th="Respuesta"${alto}>${!x.claves.length ? '' : conRespuesta ? `<span class="tablero__dada tablero__dada--${r}">${esc(comoSeDice(r))}</span> <button type="button" class="casos__link" data-k="r-${x.n}" data-responder="" data-n="${x.n}">Cambiar</button>`
          : `${r === 'despues' ? '<small>Para después</small>' : ''}${Object.entries(RESPUESTAS).map(([k, t]) => `<button type="button" class="btn btn--sm btn--secondary" data-k="r-${x.n}-${k}" data-responder="${k}" data-n="${x.n}">${t}</button>`).join('')}`}</td>`
          : conRespuesta ? `<td data-th="Respuesta"${alto}><span class="tablero__dada tablero__dada--${r}">${esc(comoSeDice(r))}</span></td>` : ''}</tr>
        ${alto ? `<tr class="tablero__porque"><td colspan="${1 + conConcepto + columnas.length}">${porQue}</td></tr>` : ''}
        ${abierta ? `<tr class="casos__cuenta"><td colspan="${ancho}">${cuentaDe(c, x)}${crucesDe(c, x)}</td></tr>` : ''}</tbody>`;
    };
    return `<table class="casos__tabla tablero__tabla"><thead><tr>${responde ? '<td></td>' : ''}${orden('legajo', May(c.unidad.one), ' class="tablero__quien"')}${conConcepto ? orden('concepto', 'Concepto') : ''}${orden('que', 'Qué pasó')}
        ${columnas.map(k => (k.i === ultima && k.num ? orden('dif', k.label, ' class="num"') : `<th scope="col" class="${k.num ? 'num' : ''}">${rotulo(k.label)}</th>`)).join('')}${responde || conRespuesta ? '<th scope="col">Respuesta</th>' : ''}</tr></thead>
      ${aLaVista.map((x, i) => (porProblema && x.tipo !== aLaVista[i - 1]?.tipo ? cabeza(x.tipo) : '') + fila(x)).join('')}</table>
      ${xs.length > aLaVista.length ? `<button type="button" class="casos__mas" data-k="mas" data-mas>Ver más (quedan ${ent(xs.length - aLaVista.length)})</button>` : ''}`;
  }

  function accionesHtml(xs, cual, U) {
    const elegibles = xs.filter(x => x.claves.length), n = U.elegidas.size, todas = n > 0 && n === elegibles.length;
    return `<div class="tablero__acciones${elegibles.length > 1 ? ' tablero__acciones--fija' : ''}">
      <label class="tablero__todos"><input type="checkbox" data-k="todos" data-todos${todas ? ' checked' : ''}${n && !todas ? ' data-parcial' : ''}> ${n ? `<strong>${plural(n, 'elegido', 'elegidos')}</strong>${todas ? '' : ` de ${ent(elegibles.length)}`}` : elegibles.length === 1 ? 'Elegir el único de la lista' : `Elegir los ${ent(elegibles.length)} de la lista`}</label>
      <span class="tablero__botones">${Object.entries(RESPUESTAS).map(([k, t]) => `<button type="button" class="btn btn--sm btn--${k === 'bien' && cual === 'falta' ? 'primary' : 'secondary'}" data-k="b-${k}" data-varias="${k}"${n ? '' : ' disabled'}>${t}</button>`).join('')}
        ${cual === 'resueltos' ? `<button type="button" class="btn btn--sm btn--secondary" data-k="b-sacar" data-varias=""${n ? '' : ' disabled'}>Dejar sin resolver</button>` : ''}</span></div>`;
  }

  const SIN_CUENTA = ['sincontrolar', 'nocompara', 'sinmovimientos'];
  const sinFilasDe = (c, g = gruposDe(c)) => SIN_CUENTA.includes(c.estado) || !Object.keys(NOMBRES).some(k => g[k].length);
  /** Si no hay casos para listar, lo único que hay es la planilla: se ve sin pedirla. */
  const enPlanilla = (c) => c.conPlanilla && (sinFilasDe(c) || deUno(c.id).grupo === 'planilla');

  function controlHtml(c) {
    const U = deUno(c.id), g = gruposDe(c), { totales, faltan, P } = datosDe(c), solo = soloLectura(), planilla = enPlanilla(c);
    const cual = grupoALaVista(g, U.grupo), todas = g[cual], xs = elegirFilas(todas, U.f), prox = siguiente(c);
    const enLista = new Set(xs.map(x => x.n));
    // Lo que se responde es lo que se ve: al filtrar, lo que sale de la lista deja de estar elegido.
    U.elegidas = new Set([...U.elegidas].filter(n => enLista.has(n)));
    const sinCuenta = SIN_CUENTA.includes(c.estado), sinFilas = sinFilasDe(c, g);
    const filtra = Object.entries(U.f).some(([k, v]) => v && !['orden', 'alReves'].includes(k));
    const { total, hechas, corregir } = cuenta(c), terminado = total > 0 && hechas === total;
    const conteo = [fraseDelControl(c), c.results?.comprobado, c.results?.cambiaron].filter(Boolean).join(' · ');
    const generales = generalesDe(c);
    return `
      <div class="tablero__nav"><div class="tablero__botones"><button type="button" class="btn btn--sm btn--ghost" data-k="volver" data-volver>← Todos los controles</button>${E.vino ? `<button type="button" class="btn btn--sm btn--ghost" data-k="vino" data-vuelve-al-caso>← ${esc(E.vino.label)}, legajo ${esc(E.vino.quien)}</button>` : ''}</div>
        ${prox ? `<button type="button" class="btn btn--sm btn--ghost" data-k="prox" data-abrir="${esc(prox.id)}">Siguiente: ${esc(prox.label)}</button>` : ''}</div>
      <header class="tablero__cab"><div class="tablero__titulo"><h2><span class="status-dot status-dot--${c.punto}" aria-hidden="true"></span>${esc(c.label)}</h2><span data-que-compara></span></div>
        ${conteo ? `<p class="tablero__conteo">${esc(conteo)}</p>` : ''}
        ${totales ? `<dl class="tablero__totales">${totales.map(t => `<div><dt>${esc(t.label)}</dt><dd>${t.pct && t.valor > 0 ? '+' : ''}${formatAmount(t.valor)}${t.pct ? ` (${t.pct})` : ''}</dd></div>`).join('')}</dl>` : ''}</header>
      ${terminado ? `<p class="tablero__listo${corregir ? ' tablero__listo--corregir' : ''}" role="status">${corregir ? `Respondiste todo. ${corregir === 1 ? 'Queda 1' : `Quedan ${ent(corregir)}`} para corregir en el sistema.` : 'Este control está resuelto.'} ${prox ? `<button type="button" class="btn btn--sm btn--primary" data-k="prox2" data-abrir="${esc(prox.id)}">Seguir con ${esc(prox.label)}</button>` : '<button type="button" class="btn btn--sm btn--primary" data-k="volver2" data-volver>Volver a todos los controles</button>'}</p>` : ''}
      ${U.ultima && !solo ? `<p class="tablero__ultima" role="status">${esc(U.ultima.texto)} <button type="button" class="casos__link" data-k="deshacer" data-deshacer>Deshacer</button></p>` : ''}
      ${solo && total ? '<p class="tablero__aviso">La corrida está marcada como revisada. Para cambiar una respuesta, volvela a borrador.</p>' : ''}
      ${c.avisos.length ? `<ul class="avisos-lista">${c.avisos.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
      ${generales.map(x => avisoHtml(x.aviso, { n: x.n, respuesta: g.r.get(x.n), soloLectura: solo })).join('')}
      ${sinFilas ? '' : `<div class="tablero__barra"><div class="tablero__etapas" role="group" aria-label="Qué filas ver">${Object.entries(NOMBRES).filter(([k]) => g[k].length).map(([k, t]) => `<button type="button" class="casos__opcion" data-k="g-${k}" data-grupo="${k}" aria-pressed="${!planilla && k === cual}">${t} <span>${ent(g[k].length)}</span></button>`).join('')}
        ${c.conPlanilla ? `<button type="button" class="casos__opcion" data-k="g-planilla" data-grupo="planilla" aria-pressed="${planilla}">Planilla completa</button>` : ''}</div>
        ${!planilla && agrupable(c) && ['falta', 'resueltos'].includes(cual) ? `<div class="tablero__etapas" role="group" aria-label="Agrupar"><span class="tablero__rotulo">Agrupar por</span>${[['legajo', 'Empleado'], ['problema', 'Problema']].map(([k, t]) => `<button type="button" class="casos__opcion" data-k="agrupa-${k}" data-agrupa="${k}" aria-pressed="${(U.agrupa || 'legajo') === k}">${t}</button>`).join('')}</div>` : ''}</div>`}
      ${planilla || sinFilas ? '' : `
        ${todas.length >= CON_FILTROS || filtra ? filtrosHtml(c, todas, U.f) : ''}
        ${filtra ? `<p class="casos__cuenta-filas" role="status">${ent(xs.length)} de ${ent(todas.length)}. <button type="button" class="casos__link" data-k="quitar" data-quitar>Quitar filtros</button></p>` : ''}
        ${(cual === 'falta' || cual === 'resueltos') && !solo && xs.some(x => x.claves.length) ? accionesHtml(xs, cual, U) : ''}
        ${xs.length ? tablaHtml(c, xs, g, cual, U) + (P && c.results.sistema !== 'axton' && !P.esParametros && !P.filas.some(x => x.persona) && P.filas.some(x => x.f.legajo) ? '<p class="tablero__pie">Para ver nombre, convenio y cargo, bajá el paquete de nuevo.</p>' : '') : '<p class="casos__nada">Nada coincide con lo que elegiste.</p>'}`}
      ${!planilla && !sinCuenta && faltan && (cual === 'bien' || !g.bien.length) ? `<p class="tablero__pie">${sinFilas ? '' : `${g.bien.length ? `Otros ${cuantos(c, faltan)} también dieron bien` : `${May(cuantos(c, faltan))} ${faltan === 1 ? 'dio' : 'dieron'} bien`}. `}${
        P ? 'Es una corrida de antes: volvé a ejecutarla para ver la cuenta de cada uno.' : 'Este control guarda sólo lo que marca: no hay una cuenta de cada uno para abrir.'}</p>` : ''}
      <details class="planilla__plegado" data-pliegue="aceptar"${sinFilas || E.desplegados.has('aceptar') ? ' open' : ''} hidden><summary></summary><div data-aceptar></div></details>`;
  }

  // ── Pintar y escuchar ──────────────────────────────────────────────────────

  // La planilla y el modo revisión se dibujan solos: van afuera de lo que esta pantalla vuelve a pintar.
  host.innerHTML = `<div class="tablero" data-zona="cierre"></div><div data-zona="avisos"></div><div data-zona="revision"></div><div class="tablero" data-zona="cuerpo"></div>
    <div data-zona="planilla"></div><div data-zona="pie"></div>`;
  const zona = Object.fromEntries([...host.children].map(z => [z.dataset.zona, z]));
  const raiz = zona.cuerpo, propias = [zona.cierre, raiz];
  const abierto = () => controles.find(c => c.id === E.abierto);
  const conK = (k) => propias.map(z => z.querySelector(`[data-k="${CSS.escape(k)}"]`)).find(Boolean);

  function pintar() {
    const activo = propias.some(z => z.contains(document.activeElement)) ? document.activeElement : null, k = activo?.dataset.k;
    const cursor = k && activo.matches('input[type=search], input[type=text]') ? activo.selectionStart : null;
    const c = abierto(), deAUna = !c && revision.abierta();
    zona.cierre.innerHTML = c ? '' : cierreHtml();
    raiz.innerHTML = c ? controlHtml(c) : deAUna ? '' : listaHtml();
    zona.revision.hidden = !!c;
    zona.pie.hidden = !!c || deAUna;
    zona.planilla.hidden = !c || !enPlanilla(c);
    zona.avisos.hidden = zona.revision.hidden;
    onPlanilla(zona.planilla.hidden ? null : c.id, zona.planilla);
    if (c) {
      montarAyuda(raiz.querySelector('[data-que-compara]'), c);
      const aceptar = raiz.querySelector('[data-aceptar]');
      const nombre = montarAceptables(aceptar, c.id);
      aceptar.parentElement.hidden = !nombre;
      aceptar.previousElementSibling.textContent = nombre;
    }
    onColor(comoViene().tier);
    for (const x of raiz.querySelectorAll('[data-parcial]')) x.indeterminate = true;
    const el = k && conK(k);
    if (el) { el.focus({ preventScroll: true }); if (cursor !== null) el.setSelectionRange(cursor, cursor); }
  }

  let desdeDonde = null;
  function ir(id, k = null, vino = null) {
    E.abierto = id;
    E.vino = vino;
    if (id) { deUno(id).ultima = null; desdeDonde = k ?? desdeDonde; }
    pintar();
    const foco = id ? raiz.querySelector('[data-volver]') : conK(desdeDonde || '');
    foco?.focus({ preventScroll: true });
    if (id) host.scrollIntoView({ block: 'start' });
    else foco?.scrollIntoView({ block: 'center' });
  }

  /** Con varios renglones, la lista ya es la comparación: abrirlos todos la tapa. */
  const abrirSi = (xs) => new Set(xs.length === 1 ? [xs[0].n] : []);

  /** Un control con ese legajo ya buscado y abierto. */
  function irAlLegajo(id, key, k) {
    const { c, suyas } = delLegajo(id, key), U = deUno(id);
    if (suyas.length) {
      const r = respuestasDeFilas(c.resp.decisiones(), id, suyas), falta = suyas.some(x => !estaResuelta(r.get(x.n)));
      Object.assign(U, { grupo: falta ? 'falta' : 'resueltos', tandas: 0, elegidas: new Set(), abiertas: abrirSi(suyas) });
      Object.assign(U.f, SIN_FILTROS, { busca: suyas[0].quien });
    }
    ir(id, k);
  }

  /** Desde un caso, el mismo legajo en otro control: dé bien o mal. Arriba queda cómo volver al caso. */
  function irAlCruce(c, n, id) {
    const x = datosDe(c).filas[n], o = controles.find(y => y.id === id), U = deUno(id);
    const suyas = filasDelLegajo(datosDe(o).filas, { quien: x.quien, sociedad: x.fila?.f.sociedad }, claveDe), g = gruposDe(o);
    const grupo = ['falta', 'resueltos', 'aviso', 'bien'].find(k => g[k].some(y => suyas.includes(y)));
    Object.assign(U, { grupo, tandas: 0, elegidas: new Set(), abiertas: abrirSi(suyas) });
    Object.assign(U.f, SIN_FILTROS, { busca: suyas[0].quien });
    ir(id, null, { id: c.id, label: c.label, quien: x.quien, n });
  }

  async function responder(c, xs, opcion) {
    // Cada renglón guarda su respuesta, y la nota que tuviera: así vale igual en la planilla y en el modo revisión.
    const U = deUno(c.id), claves = xs.flatMap(x => (x.partes || [x]).map(p => p.claves)), antes = c.resp.decisiones();
    U.elegidas = new Set([...U.elegidas].filter(n => !xs.some(x => x.n === n)));
    const quien = xs.length === 1 && xs[0].aviso ? xs[0].aviso.titulo : xs.length === 1 ? `${xs[0].quien}${xs[0].persona ? ` ${xs[0].persona}` : ''}` : xs[0].partes ? cuantos(c, xs.length) : `${ent(xs.length)} filas`;
    U.ultima = { claves: claves.flat(), antes, texto: opcion ? `${quien}: «${comoSeDice(opcion)}».` : `${quien}: sin resolver.` };
    if (!await c.resp.guardar(ds => conRespuestaDeFilas(ds, c.id, claves, opcion))) U.ultima = null;
    // Respondido todo lo filtrado, se vuelve a la lista entera para seguir con lo que queda.
    const g = gruposDe(c), quedan = g[U.grupo || 'falta'] || [];
    if (quedan.length && !elegirFilas(quedan, U.f).length) Object.assign(U.f, SIN_FILTROS);
    pintar();
  }

  const alTocar = async (e) => {
    const b = e.target.closest('button'), d = b?.dataset;
    if (!d) return;
    const c = abierto();
    if (d.delLegajo) return irAlLegajo(d.abrir, d.delLegajo, d.k);
    if (d.abrir) return ir(d.abrir, c ? null : d.k);
    if (d.cuadro) return ir(d.cuadro, d.k);
    if ('volver' in d) return ir(null);
    if ('revisar' in d) return revision.alternar();
    if (d.por) { E.por = d.por; return pintar(); }
    if (d.varios !== undefined) { Object.assign(E.legajo, { varios: !!d.varios, tandas: 0 }); return pintar(); }
    if ('masLegajos' in d) { E.legajo.tandas++; return pintar(); }
    if ('revisada' in d) return onRevisada();
    if (d.etapaTablero !== undefined) { E.etapa = d.etapaTablero; E.busca = ''; return pintar(); }
    if ('copiar' in d) {
      try {
        await copyRowsToClipboard(['Control', 'Legajo', 'Nombre', 'Concepto', 'Qué pasó'], paraCorregir());
        showToast('Lista copiada. Lleva legajos: es de uso interno del estudio.', 'success');
      } catch (err) { showToast(`No se pudo copiar la lista. ${mensajeError(err)}`, 'danger'); }
      return undefined;
    }
    if (!c) return undefined;
    const U = deUno(c.id), { filas } = datosDe(c);
    if ('vuelveAlCaso' in d) {
      const { id, n } = E.vino;
      ir(id);
      const caso = conK(`a-${n}`);
      caso?.focus({ preventScroll: true });
      caso?.scrollIntoView({ block: 'start' });
      return undefined;
    }
    if (d.cruce) { const n = Number(d.n); if (U.cruces.get(n) === d.cruce) U.cruces.delete(n); else U.cruces.set(n, d.cruce); pintar(); raiz.querySelector('.cruces__adentro')?.scrollIntoView({ block: 'nearest' }); return undefined; }
    if (d.irCruce) return irAlCruce(c, Number(d.n), d.irCruce);
    if ('deshacer' in d) {
      const { claves, antes } = U.ultima;
      U.ultima = null;
      if (!await c.resp.guardar(ds => conLoDeAntes(ds, { controlId: c.id, claves }, antes))) pintar();
      return undefined;
    }
    if (d.responder !== undefined) return responder(c, [filas[Number(d.n)]], d.responder);
    if (d.varias !== undefined) return responder(c, [...U.elegidas].map(n => filas[n]), d.varias);
    if (d.grupo) { U.grupo = d.grupo; U.tandas = 0; U.elegidas.clear(); Object.assign(U.f, { tipo: '', concepto: '' }); }
    else if (d.abre) { const n = Number(d.abre); if (!U.abiertas.delete(n)) U.abiertas.add(n); }
    else if (d.agrupa) { U.agrupa = d.agrupa; U.tandas = 0; }
    else if (d.orden) { U.f.alReves = U.f.orden === d.orden && !U.f.alReves; U.f.orden = d.orden; }
    else if ('mas' in d) U.tandas++;
    else if ('quitar' in d) Object.assign(U.f, SIN_FILTROS);
    else return undefined;
    return pintar();
  };
  propias.forEach(z => z.addEventListener('click', alTocar));

  let desdeCual = null;
  raiz.addEventListener('click', (e) => {
    const t = e.target.closest('[data-elegir]');
    if (!t) return;
    const c = abierto(), U = deUno(c.id), n = Number(t.dataset.elegir);
    // Con Mayúsculas apretado se eligen todas las que hay entre la última y ésta, como en una planilla.
    const orden = [...raiz.querySelectorAll('[data-elegir]')].map(x => Number(x.dataset.elegir));
    const a = orden.indexOf(desdeCual), z = orden.indexOf(n);
    for (const x of e.shiftKey && a >= 0 ? orden.slice(Math.min(a, z), Math.max(a, z) + 1) : [n]) U.elegidas[t.checked ? 'add' : 'delete'](x);
    desdeCual = n;
    pintar();
  });

  raiz.addEventListener('change', (e) => {
    const c = abierto(), U = c && deUno(c.id);
    if (!U) return;
    if ('todos' in e.target.dataset) {
      const xs = elegirFilas(gruposDe(c)[grupoALaVista(gruposDe(c), U.grupo)], U.f).filter(x => x.claves.length);
      U.elegidas = new Set(e.target.checked ? xs.map(x => x.n) : []);
      pintar();
    } else if (e.target.dataset.elegirProblema) {
      const g = gruposDe(c);
      for (const x of elegirFilas(g[grupoALaVista(g, U.grupo)], U.f)) if (x.claves.length && x.tipo === e.target.dataset.elegirProblema) U.elegidas[e.target.checked ? 'add' : 'delete'](x.n);
      pintar();
    } else if (e.target.matches('select[data-f]')) { U.f[e.target.dataset.f] = e.target.value; U.tandas = 0; pintar(); }
  });
  raiz.addEventListener('input', (e) => {
    if (e.target.matches('[data-busca-legajo]')) { Object.assign(E.legajo, { busca: e.target.value, tandas: 0 }); return pintar(); }
    if (e.target.matches('[data-busca-control]')) { E.busca = e.target.value; return pintar(); }
    const c = abierto();
    if (!c || !e.target.matches('input[data-f]')) return undefined;
    const U = deUno(c.id);
    U.f[e.target.dataset.f] = e.target.value;
    U.tandas = 0;
    return pintar();
  });
  raiz.addEventListener('toggle', (e) => { if (e.target.matches('.tablero__corregir')) E.corregirAbierto = e.target.open;
    else if (e.target.dataset.pliegue) E.desplegados[e.target.open ? 'add' : 'delete'](e.target.dataset.pliegue); }, true);

  pintar();
  return { pintar, abrir: ir, abrirPlanilla: (id, k) => { deUno(id).grupo = 'planilla'; if (E.abierto === id) pintar(); else ir(id, k); }, estado: () => ({ ...E }), lugares: { avisos: zona.avisos, revision: zona.revision, planilla: zona.planilla, pie: zona.pie, cuerpo: raiz } };
}
