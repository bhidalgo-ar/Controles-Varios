// tablero.js — La solapa «Controles» de los resultados: una línea por control y, al entrar, sus casos en una tabla (D-222).
//
// Es lo primero que se ve de una corrida. Arriba lo que hay que resolver y abajo lo que dio bien, que también se abre: quien
// liquida quiere ver qué se comparó, no que le digan que está bien. Adentro de un control se eligen filas y se responden
// juntas. Los avisos, las notas y las otras formas de verlo (Resumen y Detalle) quedan a un clic.
//
// Qué filas hay y a qué diferencias responde cada una lo decide js/controls/tablero.js.

import { filasDelControl, totalesDelControl, elegirFilas, respuestasDeFilas, estaResuelta, GRUPOS, ORDENES } from '../controls/tablero.js';
import { conRespuestaDeFilas, conLoDeAntes, etiquetaDe } from '../controls/decisiones.js';
import { leerRecibo } from '../controls/reciboNetos.js';
import { ETAPAS, etapaDe, ordenadosPorEtapa } from '../controls/etapas.js';
import { formatAmount } from '../utils/currency.js';
import { copyRowsToClipboard } from '../utils/exportData.js';
import { mensajeError } from '../utils/mensajeError.js';
import { cuentaHtml, quienEsHtml } from './casosDelPaquete.js';
import { reciboHtml, resumenHtml, comoLoCalculoHtml, sentido } from './reciboNetos.js';
import { renderHelpPopover } from './helpPopover.js';
import { showToast } from './toast.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** En un encabezado el mes no se separa de su año. */
const rotulo = (s) => esc(s).replace(/ (\d{4})/g, '\u00a0$1');
const ent = (n) => Number(n).toLocaleString('es-AR');
const plural = (n, uno, muchos) => `${ent(n)} ${n === 1 ? uno : muchos}`;
const May = (s) => s.charAt(0).toUpperCase() + s.slice(1);

const POR_TANDA = 50;
/** Con menos filas que éstas no hace falta buscar ni filtrar. */
const CON_FILTROS = 6;
const SIN_FILTROS = { busca: '', tipo: '', concepto: '', desde: '', hasta: '' };
/** Las dos respuestas de todos los días. Las otras dos del modo revisión siguen ahí, y acá se muestran si alguien las usó. */
const RESPUESTAS = { bien: 'Está bien', corregir: 'Lo corrijo' };
const comoSeDice = (r) => RESPUESTAS[r] || (r === 'varias' ? 'Con varias respuestas' : etiquetaDe(r));

/**
 * @param {HTMLElement} host
 * @param {object} opts
 * @param {object[]} opts.controles  `{ id, label, mira, tier, punto, estado, summary, results, items, unidad:{one,many}, resp, avisos, notas }`;
 *   `estado` es el grupo de `estadoDe` (diferencias, sincontrolar, cerro, nocompara) y `resp`, cómo se leen y guardan respuestas; `mira`, qué compara, en una frase
 * @param {number} opts.avisosDeArchivos  cuántos avisos tiene la corrida entera: se leen en el Resumen
 * @param {(controlId: string) => void} opts.onDetalle
 * @param {() => void} opts.onResumen
 * @param {() => void} opts.onRevisada  marca la corrida como revisada
 * @param {object} [opts.inicial]  lo que devolvió `estado()`: cómo estaba la pantalla
 * @returns {{ pintar(): void, estado(): object }}
 */
export function montarTablero(host, { controles: losControles, avisosDeArchivos, onDetalle, onResumen, onRevisada, inicial }) {
  // La lista y «Siguiente» van por momento de la nómina: pre nómina, nómina y post nómina (D-228).
  const controles = ordenadosPorEtapa(losControles, c => c.id);
  const E = { abierto: null, etapa: '', porControl: new Map(), ...inicial };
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
    if (!E.porControl.has(id)) E.porControl.set(id, { grupo: '', f: { ...SIN_FILTROS, orden: 'dif', alReves: false }, elegidas: new Set(), abiertas: new Set(), tandas: 0, ultima: null });
    return E.porControl.get(id);
  };
  const soloLectura = () => controles[0]?.resp.soloLectura();
  const cuenta = (c) => {
    const { respondibles } = datosDe(c), r = respuestasDeFilas(c.resp.decisiones(), c.id, respondibles);
    return { total: respondibles.length, hechas: [...r.values()].filter(estaResuelta).length };
  };
  const cuantos = (c, n) => plural(n, c.unidad.one, c.unidad.many);

  // ── Todos los controles ────────────────────────────────────────────────────

  /** Qué se comparó, para una línea que dio bien: los dos totales si es un control en pesos, o a cuántos miró. */
  function evidencia(c) {
    const { totales } = datosDe(c);
    if (totales) return totales.slice(0, 2).map(t => `${t.label}: ${formatAmount(t.valor)}`).join(' · ');
    return c.summary.unitsTotal > 0 ? `Se miraron ${cuantos(c, c.summary.unitsTotal)}` : c.summary.headline || '';
  }

  function lineaHtml(c, grupo) {
    const { summary } = c, n = summary.unitsWithDiff || 0, { total, hechas } = cuenta(c);
    const conCasos = grupo === 'resolver' || grupo === 'resueltos';
    const avisos = c.avisos.length && !conCasos ? ` · ${plural(c.avisos.length, 'aviso', 'avisos')}` : '';
    const bajada = grupo === 'resolver' || grupo === 'resueltos' ? (n ? `${ent(n)} de ${cuantos(c, summary.unitsTotal)}` : summary.unitsTotal > 0 ? `${cuantos(c, summary.unitsTotal)} bien, y algo para mirar que no es de uno` : `Algo para mirar que no es de ${c.unidad.fem ? 'una' : 'un'} ${c.unidad.one}`)
      : grupo === 'bien' ? evidencia(c) + avisos : summary.headline || '';
    const derecha = conCasos ? `<span class="tablero__avance"><span>${ent(hechas)} de ${ent(total)} <small>resueltos</small></span><i aria-hidden="true"><b style="width:${total ? Math.round(hechas / total * 100) : 0}%"></b></i></span>`
      : `<span class="tablero__fin tablero__fin--${grupo}">${{ sincontrolar: 'Sin controlar', bien: 'Dio bien', reportes: 'Reporte' }[grupo]}</span>`;
    return `<li><button type="button" class="tablero__linea" data-k="c-${esc(c.id)}" data-abrir="${esc(c.id)}">
      <span class="status-dot status-dot--${grupo === 'resueltos' ? 'ok' : c.punto}" aria-hidden="true"></span>
      <span class="tablero__nombre"><strong>${esc(c.label)}</strong><small>${esc(bajada)}</small></span>${derecha}</button></li>`;
  }

  function listaHtml() {
    const deEtapa = (c) => !E.etapa || etapaDe(c.id) === E.etapa;
    const grupoDe = (c) => {
      if (c.estado === 'sincontrolar') return 'sincontrolar';
      if (c.estado === 'nocompara') return 'reportes';
      const { total, hechas } = cuenta(c);
      return !total ? 'bien' : hechas === total ? 'resueltos' : 'resolver';
    };
    const con = controles.map(c => ({ c, grupo: grupoDe(c) }));
    const falta = con.filter(x => x.grupo === 'resolver').reduce((s, { c }) => { const { total, hechas } = cuenta(c); return s + total - hechas; }, 0);
    const casos = controles.reduce((s, c) => s + (c.estado === 'sincontrolar' ? 0 : cuenta(c).total), 0);
    const nFaltan = con.filter(x => x.grupo === 'resolver').length, nSin = con.filter(x => x.grupo === 'sincontrolar').length, nBien = con.filter(x => x.grupo === 'bien').length;
    const titulo = falta ? `${falta === 1 ? 'Falta resolver 1 caso' : `Faltan resolver ${ent(falta)} casos`} en ${plural(nFaltan, 'control', 'controles')}`
      : casos ? 'Todos los casos están resueltos' : nBien ? 'Ningún control encontró diferencias' : 'No hay diferencias para resolver';
    const etapas = ETAPAS.map(e => ({ ...e, suyos: con.filter(x => etapaDe(x.c.id) === e.id) })).filter(e => e.suyos.length);
    /** Un filtro, y abajo cuántos de sus controles dieron bien. El que sólo genera un reporte no da ni bien ni mal. */
    const filtro = ({ id, nombre, suyos }) => {
      const bien = suyos.filter(x => x.grupo === 'bien').length, de = suyos.filter(x => x.grupo !== 'reportes').length;
      return `<button type="button" class="casos__opcion tablero__etapa" data-k="e-${id}" data-etapa-tablero="${id}" aria-pressed="${id === E.etapa}">${esc(nombre)} <span>${ent(suyos.length)}</span>${
        de ? `<small><i aria-hidden="true"><b style="width:${Math.round(bien / de * 100)}%"></b></i>${ent(bien)} bien</small>` : ''}</button>`;
    };
    const seccion = (id, tit) => {
      const xs = con.filter(x => x.grupo === id && deEtapa(x.c));
      return xs.length ? `<section class="tablero__grupo"><h3>${tit} <span>${ent(xs.length)}</span></h3><ul>${xs.map(x => lineaHtml(x.c, id)).join('')}</ul></section>` : '';
    };
    return `
      <header class="tablero__cierre">
        <div><h2>${titulo}</h2>
          <p>${[casos && `${ent(casos - falta)} de ${ent(casos)} resueltos`, nBien && `${plural(nBien, 'control dio bien', 'controles dieron bien')}`, nSin && `${plural(nSin, 'control no se pudo correr', 'controles no se pudieron correr')}`].filter(Boolean).join(' · ')}</p></div>
        ${!falta && casos && !soloLectura() ? '<button type="button" class="btn btn--primary" data-k="revisada" data-revisada>Marcar como revisada</button>' : ''}
        ${casos ? `<i class="tablero__barra" aria-hidden="true"><b style="width:${Math.round((casos - falta) / casos * 100)}%"></b></i>` : ''}
      </header>
      ${avisosDeArchivos ? `<p class="tablero__aviso">${plural(avisosDeArchivos, 'aviso', 'avisos')} sobre los archivos de esta corrida. <button type="button" class="casos__link" data-k="avisos" data-resumen>Ver en el Resumen</button></p>` : ''}
      ${etapas.length > 1 ? `<div class="tablero__etapas" role="group" aria-label="Etapa">
        ${[{ id: '', nombre: 'Todos', suyos: con }, ...etapas].map(filtro).join('')}</div>` : ''}
      ${seccion('resolver', 'Para resolver')}${seccion('sincontrolar', 'No se pudieron controlar')}${seccion('resueltos', 'Ya resueltos')}${seccion('bien', 'Dieron bien')}${seccion('reportes', 'Sólo reportes')}
      ${paraCorregirHtml()}`;
  }

  /** Lo que se respondió «Lo corrijo», de todos los controles: es la lista con la que se va al sistema. */
  const paraCorregir = () => controles.flatMap(c => {
    const { respondibles } = datosDe(c), r = respuestasDeFilas(c.resp.decisiones(), c.id, respondibles);
    return respondibles.filter(x => r.get(x.n) === 'corregir').map(x => [c.label, x.quien, x.persona, x.conceptos.join(', '), [x.que, x.detalle].filter(Boolean).join('. ')]);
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
    const corte = c.id === 'm4p_netos' && /^[\d.,]+$/.test(c.results?.umbralPct || '') ? ` Marca a quien varía más del ${c.results.umbralPct} %.` : '';
    renderHelpPopover(donde, { label: 'Qué compara', bodyHtml: `${c.mira ? `<p>${esc(c.mira + corte)}</p>` : ''}<button type="button" class="casos__link" data-guide="${esc(c.id)}">Ver la guía</button>` });
  }

  /** Las filas de cada pestaña de adentro, con lo respondido hasta ahora. */
  function gruposDe(c) {
    const { filas } = datosDe(c), r = respuestasDeFilas(c.resp.decisiones(), c.id, filas);
    const casos = filas.filter(x => x.grupo === 'caso');
    const falta = casos.filter(x => !estaResuelta(r.get(x.n)));
    return { r, falta, resueltos: casos.filter(x => estaResuelta(r.get(x.n))), bien: filas.filter(x => x.grupo === 'bien'), aviso: filas.filter(x => x.grupo === 'aviso') };
  }
  const NOMBRES = { falta: GRUPOS.caso, resueltos: 'Ya resueltos', bien: GRUPOS.bien, aviso: GRUPOS.aviso };
  const grupoALaVista = (g, elegido) => (g[elegido]?.length ? elegido : ['falta', 'resueltos', 'bien', 'aviso'].find(k => g[k].length) || 'falta');

  /** El próximo de la lista al que le falta algo; después del último, vuelve al primero. */
  const siguiente = (c) => {
    const desde = controles.indexOf(c);
    return [...controles.slice(desde + 1), ...controles.slice(0, desde)].find(x => {
      if (x.estado === 'sincontrolar' || x.estado === 'nocompara') return false;
      const { total, hechas } = cuenta(x);
      return hechas < total;
    }) || null;
  };

  function fraseDelControl(c) {
    const { summary } = c, n = summary.unitsWithDiff || 0, total = summary.unitsTotal;
    if (c.estado === 'sincontrolar' || total == null || total === 0) return summary.headline || '';
    const { dudosos } = datosDe(c), bien = total - n - dudosos, generales = c.items.filter(i => i.tipo === 'aparte').length;
    // Si las pestañas de abajo ya cuentan a todos, no se dice dos veces.
    const porGrupo = Object.values(gruposDe(c)).filter(xs => Array.isArray(xs) && xs.length).map(xs => xs.length);
    if (!generales && porGrupo.length > 1 && porGrupo.reduce((s, x) => s + x, 0) === total) return '';
    const partes = [n && `${ent(n)} para mirar`, dudosos && `${ent(dudosos)} con un aviso o sin poder comparar`, bien && `${ent(bien)} que ${bien === 1 ? 'dio' : 'dieron'} bien`].filter(Boolean);
    const como = n || dudosos ? partes.join(', ').replace(/, (?=[^,]*$)/, ' y ') : total === 1 ? 'dio bien' : `${c.unidad.fem ? 'todas' : 'todos'} dieron bien`;
    // Con dos novedades, un legajo son dos renglones: sin decirlo, los números de las pestañas parecen no cerrar.
    const varios = datosDe(c).filas.filter(x => x.grupo === 'bien').length > bien ? ` ${c.unidad.fem ? 'Una' : 'Un'} ${c.unidad.one} puede tener más de un renglón.` : '';
    return `Se ${total === 1 ? 'miró' : 'miraron'} ${cuantos(c, total)}: ${como}.${varios}${
      generales ? ` Además hay ${plural(generales, 'cosa', 'cosas')} para mirar que no ${generales === 1 ? 'es' : 'son'} de un ${c.unidad.one}.` : ''}`;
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
    if (x.fila) {
      const recibo = c.id === 'm4p_netos' && !x.fila.f.dice ? leerRecibo(x.fila.f, c.results) : null;
      if (!recibo) return hacer + cuentaHtml(P, x.fila);
      // En la lista de los que dieron bien va sólo el título: los conceptos se leen al abrirlo.
      return (x.resumen && x.grupo !== 'caso' ? resumenHtml(x.resumen, { titulo: false }) : '') + reciboHtml(recibo) + comoLoCalculoHtml(x.fila.f.obs);
    }
    return `${hacer}<button type="button" class="casos__link" data-detalle>Ver la cuenta completa en el Detalle</button>`;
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
    const aLaVista = xs.slice(0, POR_TANDA * (1 + U.tandas));
    const ancho = 2 + responde + conConcepto + columnas.length + (responde || conRespuesta);
    const fila = (x) => {
      const abierta = U.abiertas.has(x.n), r = g.r.get(x.n);
      // El porqué va en su propio renglón, a lo ancho de los importes: así cada causa entra en una línea.
      const porQue = x.resumen && x.grupo === 'caso' ? resumenHtml(x.resumen, { titulo: false }) : '', alto = porQue.trim() ? ' rowspan="2"' : '';
      return `<tbody class="tablero__caso${U.elegidas.has(x.n) ? ' tablero__elegida' : ''}"><tr>
        ${responde ? `<td class="tablero__tilde"${alto}>${x.claves.length ? `<input type="checkbox" data-k="t-${x.n}" data-elegir="${x.n}" aria-label="Elegir ${esc(x.quien)}"${U.elegidas.has(x.n) ? ' checked' : ''}>` : ''}</td>` : ''}
        <th scope="row"${alto}><button type="button" class="casos__legajo" data-k="a-${x.n}" data-abre="${x.n}" aria-expanded="${abierta}"><span class="casos__num">${esc(x.quien)}</span>${quienEsHtml(x)}</button></th>
        ${conConcepto ? `<td data-th="Concepto">${esc(x.conceptos.join(', ') || '—')}</td>` : ''}
        <td data-th="Qué pasó" class="tablero__que">${x.resumen ? (x.grupo === 'caso' ? `<strong>${esc(x.resumen.titulo)}</strong>` : esc(x.resumen.titulo))
          : `${x.que ? `<strong>${esc(x.que)}</strong>` : ''}${x.detalle ? `<span>${esc(x.detalle)}</span>` : ''}`}</td>
        ${columnas.map(k => `<td class="${k.num ? 'num' : ''}${k.i === ultima ? ` liq__dif${/^[+-]/.test(x.celdas[k.i]) ? sentido(x.dif) : ''}` : ''}" data-th="${esc(k.label)}">${esc(x.celdas[k.i] || '—')}</td>`).join('')}
        ${responde ? `<td class="tablero__resp" data-th="Respuesta"${alto}>${!x.claves.length ? '' : conRespuesta ? `<span class="tablero__dada tablero__dada--${r}">${esc(comoSeDice(r))}</span> <button type="button" class="casos__link" data-k="r-${x.n}" data-responder="" data-n="${x.n}">Cambiar</button>`
          : `${r === 'despues' ? '<small>Para después</small>' : ''}${Object.entries(RESPUESTAS).map(([k, t]) => `<button type="button" class="btn btn--sm btn--secondary" data-k="r-${x.n}-${k}" data-responder="${k}" data-n="${x.n}">${t}</button>`).join('')}`}</td>`
          : conRespuesta ? `<td data-th="Respuesta"${alto}><span class="tablero__dada tablero__dada--${r}">${esc(comoSeDice(r))}</span></td>` : ''}</tr>
        ${alto ? `<tr class="tablero__porque"><td colspan="${1 + conConcepto + columnas.length}">${porQue}</td></tr>` : ''}
        ${abierta ? `<tr class="casos__cuenta"><td colspan="${ancho}">${cuentaDe(c, x)}</td></tr>` : ''}</tbody>`;
    };
    return `<table class="casos__tabla tablero__tabla"><thead><tr>${responde ? '<td></td>' : ''}${orden('legajo', May(c.unidad.one), ' class="tablero__quien"')}${conConcepto ? orden('concepto', 'Concepto') : ''}${orden('que', 'Qué pasó')}
        ${columnas.map(k => (k.i === ultima && k.num ? orden('dif', k.label, ' class="num"') : `<th scope="col" class="${k.num ? 'num' : ''}">${rotulo(k.label)}</th>`)).join('')}${responde || conRespuesta ? '<th scope="col">Respuesta</th>' : ''}</tr></thead>
      ${aLaVista.map(fila).join('')}</table>
      ${xs.length > aLaVista.length ? `<button type="button" class="casos__mas" data-k="mas" data-mas>Ver más (quedan ${ent(xs.length - aLaVista.length)})</button>` : ''}`;
  }

  function accionesHtml(xs, cual, U) {
    const elegibles = xs.filter(x => x.claves.length), n = U.elegidas.size, todas = n > 0 && n === elegibles.length;
    return `<div class="tablero__acciones">
      <label class="tablero__todos"><input type="checkbox" data-k="todos" data-todos${todas ? ' checked' : ''}${n && !todas ? ' data-parcial' : ''}> ${n ? `<strong>${plural(n, 'elegido', 'elegidos')}</strong>${todas ? '' : ` de ${ent(elegibles.length)}`}` : elegibles.length === 1 ? 'Elegir el único de la lista' : `Elegir los ${ent(elegibles.length)} de la lista`}</label>
      <span class="tablero__botones">${Object.entries(RESPUESTAS).map(([k, t]) => `<button type="button" class="btn btn--sm btn--${k === 'bien' && cual === 'falta' ? 'primary' : 'secondary'}" data-k="b-${k}" data-varias="${k}"${n ? '' : ' disabled'}>${t}</button>`).join('')}
        ${cual === 'resueltos' ? `<button type="button" class="btn btn--sm btn--secondary" data-k="b-sacar" data-varias=""${n ? '' : ' disabled'}>Dejar sin resolver</button>` : ''}</span></div>`;
  }

  function controlHtml(c) {
    const U = deUno(c.id), g = gruposDe(c), { totales, faltan, P } = datosDe(c), solo = soloLectura();
    const cual = grupoALaVista(g, U.grupo), todas = g[cual], xs = elegirFilas(todas, U.f), prox = siguiente(c);
    const enLista = new Set(xs.map(x => x.n));
    // Lo que se responde es lo que se ve: al filtrar, lo que sale de la lista deja de estar elegido.
    U.elegidas = new Set([...U.elegidas].filter(n => enLista.has(n)));
    const sinCuenta = c.estado === 'sincontrolar' || c.estado === 'nocompara', sinFilas = sinCuenta || !todas.length;
    const filtra = Object.entries(U.f).some(([k, v]) => v && !['orden', 'alReves'].includes(k));
    const terminado = !g.falta.length && g.resueltos.length, conteo = fraseDelControl(c);
    return `
      <div class="tablero__nav"><button type="button" class="btn btn--sm btn--ghost" data-k="volver" data-volver>← Todos los controles</button>
        ${prox ? `<button type="button" class="btn btn--sm btn--ghost" data-k="prox" data-abrir="${esc(prox.id)}">Siguiente: ${esc(prox.label)}</button>` : ''}</div>
      <header class="tablero__cab"><div class="tablero__titulo"><h2><span class="status-dot status-dot--${c.punto}" aria-hidden="true"></span>${esc(c.label)}</h2><span data-que-compara></span></div>
        ${conteo ? `<p class="tablero__conteo">${esc(conteo)}</p>` : ''}
        ${totales ? `<dl class="tablero__totales">${totales.map(t => `<div><dt>${esc(t.label)}</dt><dd>${t.pct && t.valor > 0 ? '+' : ''}${formatAmount(t.valor)}${t.pct ? ` (${t.pct})` : ''}</dd></div>`).join('')}</dl>` : ''}</header>
      ${terminado ? `<p class="tablero__listo" role="status">Este control está resuelto. ${prox ? `<button type="button" class="btn btn--sm btn--primary" data-k="prox2" data-abrir="${esc(prox.id)}">Seguir con ${esc(prox.label)}</button>` : '<button type="button" class="btn btn--sm btn--primary" data-k="volver2" data-volver>Volver a todos los controles</button>'}</p>` : ''}
      ${U.ultima && !solo ? `<p class="tablero__ultima" role="status">${esc(U.ultima.texto)} <button type="button" class="casos__link" data-k="deshacer" data-deshacer>Deshacer</button></p>` : ''}
      ${solo && (g.falta.length || g.resueltos.length) ? '<p class="tablero__aviso">La corrida está marcada como revisada. Para cambiar una respuesta, volvela a borrador.</p>' : ''}
      ${sinFilas ? '' : `
        ${Object.keys(NOMBRES).filter(k => g[k].length).length > 1 ? `<div class="tablero__etapas" role="group" aria-label="Qué filas ver">${Object.entries(NOMBRES).filter(([k]) => g[k].length).map(([k, t]) => `<button type="button" class="casos__opcion" data-k="g-${k}" data-grupo="${k}" aria-pressed="${k === cual}">${t} <span>${ent(g[k].length)}</span></button>`).join('')}</div>` : ''}
        ${todas.length >= CON_FILTROS || filtra ? filtrosHtml(c, todas, U.f) : ''}
        ${filtra ? `<p class="casos__cuenta-filas" role="status">${ent(xs.length)} de ${ent(todas.length)}. <button type="button" class="casos__link" data-k="quitar" data-quitar>Quitar filtros</button></p>` : ''}
        ${(cual === 'falta' || cual === 'resueltos') && !solo && xs.some(x => x.claves.length) ? accionesHtml(xs, cual, U) : ''}
        ${xs.length ? tablaHtml(c, xs, g, cual, U) + (P && c.results.sistema !== 'axton' && !P.esParametros && !P.filas.some(x => x.persona) && P.filas.some(x => x.f.legajo) ? '<p class="tablero__pie">Para ver nombre, convenio y cargo, bajá el paquete de nuevo.</p>' : '') : '<p class="casos__nada">Nada coincide con lo que elegiste.</p>'}`}
      ${!sinCuenta && faltan && (cual === 'bien' || !g.bien.length) ? `<p class="tablero__pie">${sinFilas ? '' : `${g.bien.length ? `Otros ${cuantos(c, faltan)} también dieron bien` : `${May(cuantos(c, faltan))} ${faltan === 1 ? 'dio' : 'dieron'} bien`}. `}${
        P ? 'Es una corrida de antes: volvé a ejecutarla para ver la cuenta de cada uno.' : 'Este control guarda sólo lo que marca: no hay una cuenta de cada uno para abrir.'}</p>` : ''}
      <div class="tablero__mas">
        ${c.avisos.length || c.notas.length ? `<details${sinCuenta ? ' open' : ''}><summary>${[c.avisos.length && plural(c.avisos.length, 'aviso', 'avisos'), c.notas.length && 'cómo se calculó'].filter(Boolean).map((t, i) => (i ? t : May(t))).join(' y ')}</summary>
          <ul>${[...c.avisos, ...c.notas].map(t => `<li>${esc(t)}</li>`).join('')}</ul></details>` : ''}
        <p><button type="button" class="casos__link" data-k="detalle" data-detalle>${c.estado === 'nocompara' ? 'Abrir el reporte' : 'Ver en el Detalle'}</button></p>
      </div>`;
  }

  // ── Pintar y escuchar ──────────────────────────────────────────────────────

  host.innerHTML = '<div class="tablero"></div>';
  const raiz = host.firstElementChild;
  const abierto = () => controles.find(c => c.id === E.abierto);

  function pintar() {
    const activo = raiz.contains(document.activeElement) ? document.activeElement : null, k = activo?.dataset.k;
    const cursor = k && activo.matches('input[type=search], input[type=text]') ? activo.selectionStart : null;
    const c = abierto();
    raiz.innerHTML = c ? controlHtml(c) : listaHtml();
    if (c) montarAyuda(raiz.querySelector('[data-que-compara]'), c);
    const parcial = raiz.querySelector('[data-parcial]');
    if (parcial) parcial.indeterminate = true;
    const el = k && raiz.querySelector(`[data-k="${CSS.escape(k)}"]`);
    if (el) { el.focus({ preventScroll: true }); if (cursor !== null) el.setSelectionRange(cursor, cursor); }
  }

  function ir(id) {
    const antes = E.abierto;
    E.abierto = id;
    if (id) deUno(id).ultima = null;
    pintar();
    const foco = raiz.querySelector(id ? '[data-volver]' : `[data-abrir="${CSS.escape(antes || '')}"]`);
    foco?.focus({ preventScroll: true });
    if (id) host.scrollIntoView({ block: 'start' });
    else foco?.scrollIntoView({ block: 'center' });
  }

  async function responder(c, xs, opcion) {
    const U = deUno(c.id), claves = xs.map(x => x.claves), antes = c.resp.decisiones();
    U.elegidas = new Set([...U.elegidas].filter(n => !xs.some(x => x.n === n)));
    const quien = xs.length === 1 ? `${xs[0].quien}${xs[0].persona ? ` ${xs[0].persona}` : ''}` : `${ent(xs.length)} filas`;
    U.ultima = { claves: claves.flat(), antes, texto: opcion ? `${quien}: «${comoSeDice(opcion)}».` : `${quien}: sin resolver.` };
    if (!await c.resp.guardar(ds => conRespuestaDeFilas(ds, c.id, claves, opcion))) U.ultima = null;
    // Respondido todo lo filtrado, se vuelve a la lista entera para seguir con lo que queda.
    const g = gruposDe(c), quedan = g[U.grupo || 'falta'] || [];
    if (quedan.length && !elegirFilas(quedan, U.f).length) Object.assign(U.f, SIN_FILTROS);
    pintar();
  }

  raiz.addEventListener('click', async (e) => {
    const b = e.target.closest('button'), d = b?.dataset;
    if (!d) return;
    const c = abierto();
    if (d.abrir) return ir(d.abrir);
    if ('volver' in d) return ir(null);
    if ('resumen' in d) return onResumen();
    if ('revisada' in d) return onRevisada();
    if (d.etapaTablero !== undefined) { E.etapa = d.etapaTablero; return pintar(); }
    if ('copiar' in d) {
      try {
        await copyRowsToClipboard(['Control', 'Legajo', 'Nombre', 'Concepto', 'Qué pasó'], paraCorregir());
        showToast('Lista copiada. Lleva legajos: es de uso interno del estudio.', 'success');
      } catch (err) { showToast(`No se pudo copiar la lista. ${mensajeError(err)}`, 'danger'); }
      return undefined;
    }
    if (!c) return undefined;
    const U = deUno(c.id), { filas } = datosDe(c);
    if ('detalle' in d) return onDetalle(c.id);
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
    else if (d.orden) { U.f.alReves = U.f.orden === d.orden && !U.f.alReves; U.f.orden = d.orden; }
    else if ('mas' in d) U.tandas++;
    else if ('quitar' in d) Object.assign(U.f, SIN_FILTROS);
    else return undefined;
    return pintar();
  });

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
    } else if (e.target.matches('select[data-f]')) { U.f[e.target.dataset.f] = e.target.value; U.tandas = 0; pintar(); }
  });
  raiz.addEventListener('input', (e) => {
    const c = abierto();
    if (!c || !e.target.matches('input[data-f]')) return;
    const U = deUno(c.id);
    U.f[e.target.dataset.f] = e.target.value;
    U.tandas = 0;
    pintar();
  });
  raiz.addEventListener('toggle', (e) => { if (e.target.matches('.tablero__corregir')) E.corregirAbierto = e.target.open; }, true);

  pintar();
  return { pintar, estado: () => ({ ...E }) };
}
