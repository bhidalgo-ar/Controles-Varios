// casosDelPaquete.js — La planilla de un control del paquete (D-221): los casos iguales juntos, en la vista que elija cada uno.
//
// Cuatro vistas sobre las mismas filas: por categoría, por legajo, cuadro resumen y todo junto (con búsqueda, filtros y orden). Todo sale de
// las columnas que el control ya declaraba para su planilla: acá no se calcula ningún número. Nada obliga a correrse al
// costado: al tocar un legajo se abre abajo su cuenta completa.
//
// La respuesta de cada caso es la misma del modo revisión (js/controls/decisiones.js): se puede dar en cualquiera de los dos.

import { fechasLlanas, motivoDe, ordenDeLado } from '../controls/enCriollo.js';
import { casosDeFila } from '../controls/motivos.js';
import { textoDeLegajo } from '../controls/datosDelLegajo.js';
import { aQuienPorUso } from '../controls/impactoParametro.js';
import { OPCIONES, claveDeCaso, etiquetaDe, respuestaDeFila, respuestaDeCategoria, conRespuestaDeCategoria, conRespuestaDeFila, conRespuestaDeFilas } from '../controls/decisiones.js';
import { VISTAS, colorPorCantidad, topeDeAmarillo, formaDeVer } from '../controls/formaDeVer.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ent = (n) => Number(n).toLocaleString('es-AR');
const plural = (n, uno, muchos) => `${ent(n)} ${n === 1 ? uno : muchos}`;
const May = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const llano = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

const FIJAS = new Set(['legajo', 'obs', 'sugerencia']);
/** La columna que dice de qué concepto habla la fila, en este orden. */
const NOMBRAN = ['rubro', 'renglon', 'concepto', 'novedad', 'paso', 'columna'];
/** Lo que explica de dónde sale el dato, y no el dato: queda adentro de cada legajo. */
const DE_ORIGEN = new Set(['caso', 'origen', 'buscados', 'conQue', 'columna', 'revision', 'grupo', 'vigencia']);
/** Los dos lados de una comparación: si uno está vacío, es que ahí no está. */
const LADOS = new Set(['planilla', 'cargado', 'liquidado', 'arca', 'meta4']);
const ES_DIF = /^dif/i;
const PESA = /^(dif|saldo|variacion)/i;
const vacio = (t) => !t || t === '0,00' || t === '—';
const numeros = (t) => t.match(/\d[\d.,/]*\d|\d/g) || [];

const DE_ENTRADA = 10, POR_TANDA = 50, CONCEPTOS_A_LA_VISTA = 15;
/** Cuántos importes entran al lado del legajo; con más, va lo que cambió y el resto al abrirlo. */
const COLUMNAS = { categoria: 5, todo: 3 };
const SIN_COMPROBAR = 'No se pudo comprobar', AVISO = 'Avisos', ACEPTADO = 'Aceptado por el liquidador', SIN_DIFERENCIA = 'Sin diferencia';
const AL_FINAL = [SIN_COMPROBAR, AVISO, ACEPTADO, SIN_DIFERENCIA];
const ORDENES = {
  dif: 'Mayor diferencia primero', legajo: 'Por legajo', persona: 'Por nombre', categoria: 'Por qué pasó', concepto: 'Por concepto',
};

/** Los grupos de columnas con los mismos títulos (Jubilación, Ley 19.032: retenido, esperado, diferencia), si hay dos o más. */
function cuadroDe(cols) {
  const bandas = new Map();
  for (const c of cols) bandas.set(c.band, [...(bandas.get(c.band) || []), c]);
  const firmas = new Map();
  for (const [banda, cs] of bandas) {
    if (cs.length < 2) continue;
    const k = cs.map(c => c.label).join('|');
    firmas.set(k, [...(firmas.get(k) || []), [banda, cs]]);
  }
  return [...firmas.values()].find(g => g.length > 1) || null;
}

/**
 * Las filas del control listas para mostrar: de qué categoría es cada una, su concepto, su texto y qué respuestas le tocan.
 * Sin DOM, para poder probarlo.
 *
 * @param {object} results   el resultado guardado del control
 * @param {object[]} columns las columnas de su planilla (`columnasDe`): `{ key, label, band, csv(fila), num?, sub? }`
 * @param {Set<string>} [conocidas]  las claves que el modo revisión tiene para este control
 */
export function prepararCasos(results, columns, conocidas = new Set()) {
  const id = results.controlId, esParametros = id === 'm4p_parametros_vigencia';
  const quien = (f) => fechasLlanas(esParametros ? `${f.concepto} ${f.nombre || ''}`.trim() : f.legajo || f.quien || '—');
  const cols = columns.filter(c => !FIJAS.has(c.key) && !(esParametros && ['concepto', 'nombre', 'caso', 'impacto', 'afectados'].includes(c.key)));
  const nombra = NOMBRAN.map(k => cols.find(c => c.key === k)).find(Boolean) || null;
  const cuadro = cuadroDe(cols);
  const texto = (c, f) => fechasLlanas(String(c.csv(f) ?? '').trim());
  const pesan = cols.filter(c => PESA.test(c.key));
  const filas = results.filas.filter(f => !f.general).map((f, i) => {
    const marcada = !!f.alerta && !f.sinComparar && !f.aviso;
    const m = f.aceptado ? { grupo: '', que: '', hacer: '', propio: [fechasLlanas(f.obs)] }
      : marcada || f.aviso || f.sinComparar || f.sinComprobar ? motivoDe(id, f, results.sistema) : { grupo: '', que: '', hacer: '', propio: [] };
    const categoria = marcada ? m.grupo : f.aceptado ? ACEPTADO : f.aviso ? AVISO : f.sinComparar || f.sinComprobar ? SIN_COMPROBAR : SIN_DIFERENCIA;
    const conceptos = cuadro ? cuadro.filter(([, cs]) => cs.some(c => ES_DIF.test(c.key) && !vacio(texto(c, f)))).map(([banda]) => banda)
      : nombra ? [texto(nombra, f).replace(/^—$/, '')].filter(Boolean) : [];
    const propias = marcada ? [...new Set(casosDeFila(id, f, results).map(claveDeCaso))] : [];
    const claves = propias.length && propias.every(k => conocidas.has(k)) ? propias : marcada && conocidas.has(String(f.legajo)) ? [String(f.legajo)] : [];
    return { f, i, marcada, categoria, que: m.que, hacer: m.hacer, propio: f.tramos ? [enFechas(f.tramos)] : m.propio, conceptos, claves,
      quien: quien(f), persona: esParametros ? '' : results.nombres?.[f.legajo] || '', datos: esParametros ? '' : textoDeLegajo(results.datosLegajo?.[f.legajo], results.period),
      peso: Math.max(0, ...pesan.map(c => Math.abs(Number(f[c.key]) || 0))) };
  }).sort((a, b) => b.peso - a.peso);
  const por = new Map();
  for (const x of filas) por.set(x.categoria, [...(por.get(x.categoria) || []), x]);
  const lugar = (n) => (AL_FINAL.includes(n) ? 100 + AL_FINAL.indexOf(n) : ordenDeLado(n));
  const categorias = [...por].map(([nombre, xs]) => ({ nombre, filas: xs, marcada: xs[0].marcada, legajos: new Set(xs.map(x => x.quien)).size }))
    .sort((a, b) => lugar(a.nombre) - lugar(b.nombre) || b.legajos - a.legajos);
  return { id, esParametros, cols, nombra, cuadro, texto, filas, categorias, nombres: results.nombres || {} };
}

/** Al lado del número: el nombre y, abajo, el convenio, la categoría, el cargo y la antigüedad, lo que haya. */
export const quienEsHtml = ({ persona, datos }) => (persona || datos ? ` <span>${esc(persona)}${datos ? `<small>${esc(datos)}</small>` : ''}</span>` : '');

const celda = (label, t, clase = '') => `<td class="num${clase}" data-th="${esc(label)}">${esc(t || '—')}</td>`;

/** Un parámetro con vigencia (D-245): las fechas que se marcaron. */
const enFechas = (tramos) => May(tramos.map(([x, y]) => fechasLlanas(x === y ? `el ${x}` : `del ${x} al ${y}`)).join(', '));

/** Un parámetro con vigencia (D-245): qué conceptos lo usan, para qué, y a qué legajos les toca. */
function impactoHtml({ usos, legajos, segura }, nombres) {
  const quienes = `<ul class="impacto__legajos">${legajos.map(l => `<li><b>${esc(l)}</b> ${esc(nombres[l] || '')}</li>`).join('')}</ul>`;
  const titulo = `${segura ? 'Legajos afectados' : 'Legajos que pueden estar afectados'}: ${ent(legajos.length)}`;
  return `<table class="liq impacto"><thead><tr><th scope="col">Dónde impacta</th><th scope="col">Qué hace</th><th scope="col">A quién afecta</th></tr></thead>
    <tbody>${[...usos].sort((a, b) => (b.legajos?.length || 0) - (a.legajos?.length || 0)).map(u => `<tr><th scope="row">${esc(`${u.concepto} ${u.nombre}`)}</th><td data-th="Qué hace">${esc(u.que)}</td><td data-th="A quién afecta">${esc(aQuienPorUso(u))}</td></tr>`).join('')}</tbody></table>
    ${!legajos.length ? '' : legajos.length > DE_ENTRADA ? `<details class="casos__como"><summary>${titulo}</summary>${quienes}</details>` : `<p class="impacto__titulo">${titulo}</p>${quienes}`}`;
}

/** La cuenta completa de una fila: un renglón por grupo si las columnas se repiten, o un dato por renglón. */
export function cuentaHtml({ cols, cuadro, texto, nombres }, x) {
  const { f } = x;
  const renglones = (cs) => cs.filter(c => c.key !== 'caso').map(c => {
    const t = texto(c, f), dif = ES_DIF.test(c.key) && !vacio(t);
    return `<tr class="${dif ? 'liq__movio' : ''}"><th scope="row">${esc(c.label)}${c.sub ? ` <small>${esc(c.sub)}</small>` : ''}</th><td class="num">${esc(t || '—')}</td></tr>`;
  }).join('');
  const como = f.obs ? `<details class="casos__como"><summary>Cómo se calculó</summary><p>${esc(fechasLlanas(f.obs))}</p></details>` : '';
  if (f.impacto) return impactoHtml(f.impacto, nombres) + como;
  if (!cuadro) return `<table class="liq liq--cuenta"><tbody>${renglones(cols)}</tbody></table>${como}`;
  const enCuadro = new Set(cuadro.flatMap(([, cs]) => cs)), resto = cols.filter(c => !enCuadro.has(c));
  return `<table class="liq"><thead><tr><th scope="col">Qué se compara</th>${cuadro[0][1].map(c => `<th scope="col" class="num">${esc(c.label)}</th>`).join('')}</tr></thead>
    <tbody>${cuadro.map(([banda, cs]) => {
      const dif = cs.find(c => ES_DIF.test(c.key));
      return `<tr class="${dif && !vacio(texto(dif, f)) ? 'liq__movio' : 'liq__igual'}"><th scope="row">${esc(banda)}</th>${cs.map(c => celda(c.label, texto(c, f), c === dif ? ' liq__dif' : '')).join('')}</tr>`;
    }).join('')}</tbody></table>
    ${resto.length ? `<table class="liq liq--cuenta"><tbody><tr class="liq__aparte"><th colspan="2">De dónde sale</th></tr>${renglones(resto)}</tbody></table>` : ''}${como}`;
}

/**
 * @param {HTMLElement} panel
 * @param {object} opts
 * @param {object} opts.results
 * @param {object[]} opts.columns
 * @param {{uno:string, muchos:string}} opts.unidad
 * @param {(host: HTMLElement) => void} opts.onExport
 * @param {{ forma?: object, respuestas?: object }} [opts.contexto]  de js/ui/controlsResults.js; sin él, la lista es de sólo lectura
 */
export function renderCasosDelPaquete(panel, { results, columns, unidad, onExport, contexto = {} }) {
  const forma = contexto.forma || formaDeVer(null);
  const resp = contexto.respuestas?.claves.size ? contexto.respuestas : null;
  const P = prepararCasos(results, columns, resp?.claves);
  const id = P.id, marcadas = P.filas.filter(x => x.marcada), respondibles = marcadas.filter(x => x.claves.length);
  const conPersona = P.filas.some(x => x.persona), conConcepto = P.filas.some(x => x.conceptos.length);
  const evaluados = results.conteos?.evaluados || 0, conLegajo = !P.esParametros;
  const vistaActual = () => { const { vista } = forma.actual(); return vista === 'legajo' && !conLegajo ? 'categoria' : vista; };
  /** Se responde al lado de cada uno donde se ve a cada uno; en las otras dos vistas, la categoría entera. */
  const deAUno = () => ['legajo', 'todo'].includes(vistaActual());
  const E = { busca: '', abiertas: new Set(), cerradas: new Set(), filas: new Set(), tandas: {}, celda: null, todosLosConceptos: false,
    f: { categoria: '', concepto: '', respuesta: '', orden: 'dif' } };

  const opciones = (o, v) => Object.entries(o).map(([k, t]) => `<option value="${esc(k)}"${k === v ? ' selected' : ''}>${esc(t)}</option>`).join('');
  const nombresDeConcepto = [...new Set(P.filas.flatMap(x => x.conceptos))].sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
  const filtro = (campo, rotulo, ops, hay = true) => (hay ? `<label class="casos__filtro">${rotulo}<select class="form-select" data-filtro="${campo}">${opciones(ops, E.f[campo])}</select></label>` : '');
  panel.innerHTML = `
    <div class="casos">
      <div class="results-toolbar casos__barra">
        <div class="casos__opciones" role="group" aria-label="Cómo verlo">${Object.entries(VISTAS).filter(([k]) => k !== 'legajo' || conLegajo).map(([k, t]) => `<button type="button" class="casos__opcion" data-vista="${k}">${t}</button>`).join('')}</div>
        <div class="table-search"><div class="table-search__control"><input type="search" class="table-search__input" autocomplete="off"
          aria-label="Buscar ${conPersona ? `${unidad.uno} o nombre` : unidad.uno}" placeholder="Buscar ${conPersona ? `${unidad.uno} o nombre` : unidad.uno}"></div></div>
        <div data-exportar></div>
        <div class="casos__filtros" data-filtros hidden>
          ${filtro('categoria', 'Qué pasó', { '': 'Todas las diferencias', ...Object.fromEntries(P.categorias.map(c => [c.nombre, c.nombre])), '*': 'Todo, también lo que está bien' })}
          ${filtro('concepto', 'Concepto', { '': 'Todos', ...Object.fromEntries(nombresDeConcepto.map(n => [n, n])) }, nombresDeConcepto.length > 1)}
          ${filtro('respuesta', 'Respuesta', { '': 'Todas', '-': 'Sin respuesta', ...Object.fromEntries(OPCIONES.map(o => [o.id, o.label])) }, respondibles.length > 0)}
          ${filtro('orden', 'Orden', Object.fromEntries(Object.entries(ORDENES).filter(([k]) => (k !== 'persona' || conPersona) && (k !== 'concepto' || conConcepto))))}
        </div>
      </div>
      <div data-cuerpo></div>
    </div>`;
  const barra = panel.querySelector('.casos__barra'), cuerpo = panel.querySelector('[data-cuerpo]'), input = barra.querySelector('input');
  onExport(barra.querySelector('[data-exportar]'));

  const respuestaDe = (x) => (resp && x.claves.length ? respuestaDeFila(resp.decisiones(), id, x.claves) : '');
  const coincide = (x) => {
    const q = llano(E.busca);
    if (!q) return true;
    const exacto = P.filas.some(y => llano(y.quien) === q);
    return exacto ? llano(x.quien) === q : llano(x.quien).includes(q) || q.split(/\s+/).every(p => llano(x.persona).includes(p));
  };
  const color = (xs) => (xs[0]?.marcada === false ? 'neutro' : colorPorCantidad(new Set(xs.map(x => x.quien)).size, evaluados, forma.actual().rojoPct));
  /** Desde cuántos el color pasa a rojo: se lee al pasar el mouse por la cantidad. */
  const { rojoPct } = forma.actual(), tope = topeDeAmarillo(evaluados, rojoPct);
  const cortes = evaluados ? `${tope ? `Amarillo hasta ${plural(tope, unidad.uno, unidad.muchos)}. ` : ''}Rojo desde ${ent(tope + 1)}: pasa el ${String(rojoPct).replace('.', ',')} % de ${ent(evaluados)}.` : '';
  const legs = (xs) => new Set(xs.map(x => x.quien)).size;

  const selector = (clave, valor, sinNada, rotulo) => `<select class="form-select casos__responder" data-k="${esc(clave)}" aria-label="${esc(rotulo)}"${resp.soloLectura() ? ' disabled' : ''}>
    <option value="">${esc(sinNada)}</option>${OPCIONES.map(o => `<option value="${o.id}"${o.id === valor ? ' selected' : ''}>${esc(o.label)}</option>`).join('')}</select>`;

  /** Las filas en una tabla. Tocar el legajo abre su cuenta abajo. */
  function tablaHtml(xs, k, { conCategoria = false, max = COLUMNAS.categoria, primera = DE_ENTRADA, dentro = false } = {}) {
    const variosConceptos = !dentro && !P.cuadro && new Set(xs.flatMap(x => x.conceptos)).size > (conCategoria ? 0 : 1);
    const candidatas = P.cuadro ? [] : P.cols.filter(c => c !== P.nombra && !DE_ORIGEN.has(c.key)
      && (LADOS.has(c.key) || xs.some(x => { const t = P.texto(c, x.f); return t && t !== '—'; })));
    const vals = candidatas.length <= max ? candidatas : [];
    const difs = P.cols.filter(c => ES_DIF.test(c.key));
    const cambio = !vals.length && xs.some(x => difs.some(c => !vacio(P.texto(c, x.f))));
    const uno = !dentro && P.nombra && !variosConceptos && xs[0].conceptos[0];
    const responder = resp && deAUno() && !dentro && xs.some(x => x.claves.length);
    const hasta = primera + (E.tandas[k] || 0) * POR_TANDA;
    const columnas = 1 + variosConceptos + conCategoria + vals.length + cambio + responder;
    const fila = (x) => {
      const kf = `f${x.i}`, abierta = E.filas.has(x.i) || (xs.length === 1 && !E.filas.has(-1 - x.i));
      const visto = vals.map(c => P.texto(c, x.f)).join(' ');
      const propio = x.marcada ? x.propio.filter(t => !numeros(t).every(n => visto.includes(n))) : x.propio.length ? x.propio : [x.que, x.hacer].filter(Boolean);
      const de = cambio ? difs.map(c => [P.cuadro ? c.band : c.label, P.texto(c, x.f)]).filter(([, t]) => !vacio(t)).map(([l, t]) => `${esc(l)} <b>${esc(t)}</b>`).join(' · ') : '';
      return `<tr><th scope="row"><button type="button" class="casos__legajo" data-k="${kf}" data-fila="${x.i}" aria-expanded="${abierta}">${dentro ? `<span class="casos__num">${esc(x.conceptos.join(', ') || 'Ver la cuenta')}</span>` : `<span class="casos__num">${esc(x.quien)}</span>${quienEsHtml(x)}`}</button>${propio.length ? `<small>${esc(propio.join('. '))}</small>` : ''}</th>
        ${variosConceptos ? `<td data-th="Concepto">${esc(x.conceptos.join(', ') || '—')}</td>` : ''}${conCategoria ? `<td data-th="Qué pasó">${esc(x.marcada ? x.que : x.categoria)}</td>` : ''}
        ${vals.map(c => { const t = P.texto(c, x.f); return celda(c.label, (!t || t === '—') && LADOS.has(c.key) ? 'no está' : t, ES_DIF.test(c.key) ? ' liq__dif' : ''); }).join('')}
        ${cambio ? `<td class="num" data-th="Diferencia"><span>${de || '—'}</span></td>` : ''}
        ${responder ? `<td class="casos__celda-resp" data-th="Respuesta">${x.claves.length ? selector(`r${x.i}`, respuestaDe(x), 'Sin respuesta', `Respuesta de ${x.quien}`) : '—'}</td>` : ''}</tr>
        ${abierta ? `<tr class="casos__cuenta"><td colspan="${columnas}">${cuentaHtml(P, x)}</td></tr>` : ''}`;
    };
    return `${uno ? `<p class="casos__concepto">${esc(uno)}</p>` : ''}
      <table class="casos__tabla"><thead><tr><th scope="col">${dentro ? esc(P.nombra?.label || 'Detalle') : May(unidad.uno)}</th>${variosConceptos ? `<th scope="col">${esc(P.nombra.label)}</th>` : ''}${conCategoria ? '<th scope="col">Qué pasó</th>' : ''}
        ${vals.map(c => `<th scope="col" class="num">${esc(c.label)}</th>`).join('')}${cambio ? '<th scope="col" class="num">Diferencia</th>' : ''}${responder ? '<th scope="col">Respuesta</th>' : ''}</tr></thead>
      <tbody>${xs.slice(0, hasta).map(fila).join('')}</tbody></table>
      ${xs.length > hasta ? `<button type="button" class="casos__mas" data-k="m${esc(k)}" data-mas="${esc(k)}">Ver más (quedan ${ent(xs.length - hasta)})</button>` : ''}`;
  }

  /** Un renglón que se abre, con su cantidad a la derecha en color. */
  function plegable(k, titulo, sub, xs, adentro, { chico = false, abierta = false } = {}) {
    const si = E.busca ? !E.cerradas.has(k) : E.abiertas.has(k) || (abierta && !E.cerradas.has(k));
    return `<div class="casos__cat${chico ? ' casos__cat--chica' : ''}"><button type="button" class="casos__cab" data-k="c${esc(k)}" data-abre="${esc(k)}" aria-expanded="${si}">
        <span class="casos__tit"><strong>${esc(titulo)}</strong>${sub ? `<small>${esc(sub)}</small>` : ''}</span>
        <span class="casos__n casos__n--${color(xs)}"${xs[0]?.marcada === false ? '' : ` title="${esc(cortes)}"`}>${ent(legs(xs))}<span class="sr-only"> ${legs(xs) === 1 ? unidad.uno : unidad.muchos}</span></span></button>
      ${si ? `<div class="casos__adentro">${adentro()}</div>` : ''}</div>`;
  }

  /** Adentro de una categoría: qué pasó y qué hacer; con muchos legajos y varios conceptos, un renglón por concepto. */
  function detalleDeCategoria(cat, xs) {
    const partes = new Map();
    for (const x of xs) { const k = cat.marcada ? `${x.que}|${x.hacer}` : ''; partes.set(k, [...(partes.get(k) || []), x]); }
    return [...partes].map(([k, ys], n) => {
      const kp = `${cat.nombre}/${n}`;
      const titulo = partes.size > 1 && k ? `<p class="casos__motivo"><b>${esc(ys[0].que)}</b> ${esc(ys[0].hacer)}</p>` : '';
      const conceptos = new Map();
      if (!P.cuadro) for (const x of ys) { const c = x.conceptos[0] || 'Sin concepto'; conceptos.set(c, [...(conceptos.get(c) || []), x]); }
      if (ys.length <= DE_ENTRADA || conceptos.size < 2) return titulo + tablaHtml(ys, kp);
      return titulo + [...conceptos].sort((a, b) => b[1].length - a[1].length)
        .map(([c, zs]) => plegable(`${kp}/${c}`, c, '', zs, () => tablaHtml(zs, `${kp}/${c}`), { chico: true })).join('');
    }).join('');
  }
  const subDe = (cat) => {
    const partes = [...new Map(cat.filas.map(x => [`${x.que}|${x.hacer}`, x])).values()];
    if (!cat.marcada) return cat.nombre === SIN_DIFERENCIA ? '' : 'No cuentan como diferencia';
    return partes.length === 1 ? [partes[0].que === cat.nombre ? '' : partes[0].que, partes[0].hacer].filter(Boolean).join('. ') : partes.map(p => p.que).join(' · ');
  };

  const vistas = {
    categoria() {
      const cats = P.categorias.map(c => ({ ...c, a: c.filas.filter(coincide) })).filter(c => c.a.length);
      const pocas = marcadas.length <= DE_ENTRADA;
      return cats.map(c => plegable(c.nombre, c.nombre, subDe(c), c.a, () => detalleDeCategoria(c, c.a), { abierta: c.marcada && (pocas || cats.filter(x => x.marcada).length === 1) })).join('');
    },
    legajo() {
      const por = new Map();
      for (const x of P.filas) if (coincide(x)) por.set(x.quien, [...(por.get(x.quien) || []), x]);
      const grupos = [...por].map(([quien, xs]) => ({ quien, xs, suyas: xs.filter(x => x.marcada) })).sort((a, b) => !!b.suyas.length - !!a.suyas.length || a.quien.localeCompare(b.quien, 'es', { numeric: true }));
      if (!grupos.length) return '';
      const responder = resp && respondibles.length > 0, hasta = POR_TANDA * (1 + (E.tandas.legajo || 0));
      return `<table class="casos__tabla"><thead><tr><th scope="col">${May(unidad.uno)}</th><th scope="col">Qué pasó</th><th scope="col" class="num">Observaciones</th>${responder ? '<th scope="col">Respuesta</th>' : ''}</tr></thead>
        <tbody>${grupos.slice(0, hasta).map(({ quien, xs, suyas }) => {
          const k = `l/${quien}`, si = E.abiertas.has(k) || (grupos.length === 1 && !E.cerradas.has(k)), claves = suyas.flatMap(x => x.claves);
          return `<tr><th scope="row"><button type="button" class="casos__legajo" data-k="${esc(k)}" data-abre="${esc(k)}" aria-expanded="${si}"><span class="casos__num">${esc(quien)}</span>${quienEsHtml(xs[0])}</button></th>
            <td data-th="Qué pasó">${esc([...new Set((suyas.length ? suyas : xs).map(x => x.categoria))].join('. '))}</td><td class="num" data-th="Observaciones">${ent(suyas.length || xs.length)}</td>
            ${responder ? `<td class="casos__celda-resp" data-th="Respuesta">${claves.length ? selector(`l${quien}`, respuestaDeFila(resp.decisiones(), id, claves), 'Sin respuesta', `Respuesta de ${quien}`) : '—'}</td>` : ''}</tr>
            ${si ? `<tr class="casos__cuenta"><td colspan="${3 + responder}">${tablaHtml(xs, k, { conCategoria: new Set(xs.map(x => x.categoria)).size > 1, max: COLUMNAS.categoria, primera: POR_TANDA, dentro: true })}</td></tr>` : ''}`;
        }).join('')}</tbody></table>
        ${grupos.length > hasta ? `<button type="button" class="casos__mas" data-k="mlegajo" data-mas="legajo">Ver más (quedan ${ent(grupos.length - hasta)})</button>` : ''}`;
    },
    cuadro() {
      const cats = P.categorias.filter(c => c.marcada).map(c => ({ ...c, a: c.filas.filter(coincide) })).filter(c => c.a.length);
      if (!cats.length) return `<p class="casos__nada">${E.busca ? `«${esc(E.busca)}» no tiene diferencias en este control.` : 'No hay diferencias.'}</p>`;
      const cruza = conConcepto && cats.length <= 4;
      const de = (c, n) => (cruza ? c.a.filter(x => (x.conceptos.length ? x.conceptos : ['Sin concepto']).includes(n)) : c.a);
      const conceptos = cruza ? [...new Set(cats.flatMap(c => c.a.flatMap(x => (x.conceptos.length ? x.conceptos : ['Sin concepto']))))]
        .map(n => [n, cats.reduce((s, c) => s + de(c, n).length, 0)]).sort((a, b) => b[1] - a[1]).map(([n]) => n) : [''];
      let elegida = E.celda && cats.find(c => c.nombre === E.celda[0]) && de(cats.find(c => c.nombre === E.celda[0]), E.celda[1]).length ? E.celda : null;
      if (!elegida) { let mejor = 0; for (const n of conceptos) for (const c of cats) if (de(c, n).length > mejor) { mejor = de(c, n).length; elegida = [c.nombre, n]; } }
      const boton = (c, n) => {
        const xs = de(c, n), k = `${c.nombre}/${n}`;
        return xs.length ? `<button type="button" class="casos__celda casos__n--${color(xs)}" data-k="q${esc(k)}" data-cat="${esc(c.nombre)}" data-con="${esc(n)}" aria-pressed="${c.nombre === elegida[0] && n === elegida[1]}"
          aria-label="${esc([c.nombre, n].filter(Boolean).join(', '))}: ${plural(legs(xs), unidad.uno, unidad.muchos)}">${ent(legs(xs))}</button>` : '<span class="casos__celda casos__n--ok">0</span>';
      };
      const aLaVista = E.todosLosConceptos ? conceptos : conceptos.slice(0, CONCEPTOS_A_LA_VISTA);
      const cat = cats.find(c => c.nombre === elegida[0]), xs = de(cat, elegida[1]);
      return `${cruza ? `<table class="casos__cuadro"><thead><tr><th scope="col">${esc(P.cuadro ? 'Qué se compara' : P.nombra.label)}</th>${cats.map(c => `<th scope="col">${esc(c.nombre)}</th>`).join('')}</tr></thead>
          <tbody>${aLaVista.map(n => `<tr><th scope="row">${esc(n)}</th>${cats.map(c => `<td>${boton(c, n)}</td>`).join('')}</tr>`).join('')}</tbody></table>`
        : `<table class="casos__cuadro casos__cuadro--lista"><thead><tr><th scope="col">Qué pasó</th><th scope="col">${May(unidad.muchos)}</th></tr></thead>
          <tbody>${cats.map(c => `<tr><th scope="row">${esc(c.nombre)}</th><td>${boton(c, '')}</td></tr>`).join('')}</tbody></table>`}
        ${conceptos.length > aLaVista.length ? `<button type="button" class="casos__mas" data-k="conceptos" data-conceptos>Ver los ${ent(conceptos.length)} conceptos</button>` : ''}
        <div class="casos__elegida"><h4>${esc([cat.nombre, elegida[1]].filter(Boolean).join(': '))}</h4>${subDe(cat) ? `<p>${esc(subDe(cat))}</p>` : ''}${tablaHtml(xs, `cuadro/${elegida.join('/')}`)}</div>`;
    },
    todo() {
      const { categoria, concepto, respuesta, orden } = E.f;
      const xs = P.filas.filter(x => coincide(x) && (categoria === '*' || (categoria ? x.categoria === categoria : x.marcada))
        && (!concepto || x.conceptos.includes(concepto)) && (!respuesta || (x.claves.length && (respuestaDe(x) || '-') === respuesta)));
      const por = (f) => (a, b) => f(a).localeCompare(f(b), 'es', { numeric: true, sensitivity: 'base' });
      const cmp = { legajo: por(x => x.quien), persona: por(x => x.persona || '\uffff'), categoria: por(x => x.que || x.categoria), concepto: por(x => x.conceptos[0] || '\uffff') }[orden];
      if (cmp) xs.sort(cmp);
      const total = categoria === '*' ? P.filas.length : marcadas.length;
      const recorta = E.busca || categoria || concepto || respuesta;
      return `<p class="casos__cuenta-filas" role="status">${recorta && xs.length !== total ? `${ent(xs.length)} de ${ent(total)} observaciones` : plural(xs.length, 'observación', 'observaciones')}, en ${plural(legs(xs), unidad.uno, unidad.muchos)}.
          ${recorta ? '<button type="button" class="casos__link" data-k="quitar" data-quitar>Quitar filtros</button>' : ''}</p>
        ${xs.length ? tablaHtml(xs, 'todo', { conCategoria: true, max: COLUMNAS.todo, primera: POR_TANDA }) : '<p class="casos__nada">Nada coincide con lo que elegiste.</p>'}`;
    },
  };

  function revisionHtml() {
    if (!respondibles.length) return '';
    const ds = resp.decisiones(), solo = resp.soloLectura(), porCategoria = !deAUno();
    // Por legajo se cuentan legajos: uno está respondido cuando lo están todas sus observaciones.
    const deCada = vistaActual() === 'legajo' ? [...new Set(respondibles.map(x => x.quien))].map(q => respondibles.filter(x => x.quien === q).flatMap(x => x.claves)) : respondibles.map(x => x.claves);
    const dadas = deCada.map(claves => respuestaDeFila(ds, id, claves));
    const hechas = dadas.filter(Boolean).length, luego = dadas.filter(d => d === 'despues').length;
    const cats = P.categorias.filter(c => c.marcada && c.filas.some(x => x.claves.length));
    return `<section class="casos__revision" aria-label="Tu respuesta"><h4>Tu respuesta</h4>
      ${porCategoria ? cats.map((c, n) => {
        const claves = c.filas.filter(x => x.claves.length).map(x => x.claves), r = respuestaDeCategoria(ds, id, claves), todasPropias = r.propias === claves.length;
        return `<div class="casos__renglon"><span><strong>${esc(c.nombre)}</strong> <small>${plural(c.legajos, unidad.uno, unidad.muchos)}${r.propias && !todasPropias ? `, ${r.propias === 1 ? '1 con su propia respuesta' : `${ent(r.propias)} con su propia respuesta`}` : ''}</small></span>
          ${todasPropias ? `<span class="casos__ya">${esc(etiquetaDe(new Set(claves.map(k => respuestaDeFila(ds, id, k))).size === 1 ? respuestaDeFila(ds, id, claves[0]) : '') || 'Respondido uno por uno')}</span>` : selector(`g${n}`, r.opcion, 'Sin respuesta', `Respuesta para ${c.nombre}`)}</div>`;
      }).join('') : ''}
      <div class="casos__avance" aria-hidden="true"><i style="width:${Math.round(hechas / dadas.length * 100)}%"></i></div>
      <p role="status">${hechas === dadas.length && !luego ? '<strong class="casos__listo">Todo respondido.</strong> ' : ''}${ent(hechas)} de ${ent(dadas.length)} con respuesta${luego ? `, ${ent(luego)} para después` : ''}.${solo ? ' La corrida está marcada como revisada: para cambiar una respuesta, volvela a borrador.' : ''}</p></section>`;
  }

  function pintar() {
    const vista = vistaActual(), foco = panel.contains(document.activeElement) ? document.activeElement.dataset.k : null;
    barra.querySelectorAll('[data-vista]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.vista === vista)));
    barra.querySelector('[data-filtros]').hidden = vista !== 'todo';
    const lista = vistas[vista]();
    cuerpo.innerHTML = `${forma.cliente && forma.esPropia() ? `<p class="casos__forma"><button type="button" class="casos__link" data-k="volver" data-volver>Volver a la vista de ${esc(forma.cliente)}</button></p>` : ''}
      ${revisionHtml()}${lista || `<p class="casos__nada">«${esc(E.busca)}» no está en este control.</p>`}`;
    if (foco) cuerpo.querySelector(`[data-k="${CSS.escape(foco)}"]`)?.focus({ preventScroll: true });
  }

  const alterna = (set, v) => { if (!set.delete(v)) set.add(v); };
  panel.querySelector('.casos').addEventListener('click', (e) => {
    const b = e.target.closest('button'), d = b?.dataset;
    if (!d) return;
    if (d.vista) { forma.cambiar({ vista: d.vista }); return; }
    if ('volver' in d) { forma.volver(); return; }
    if (d.abre !== undefined) {
      const abierta = b.getAttribute('aria-expanded') === 'true';
      E[abierta ? 'abiertas' : 'cerradas'].delete(d.abre);
      E[abierta ? 'cerradas' : 'abiertas'].add(d.abre);
    } else if (d.fila) {
      const i = Number(d.fila), abierta = b.getAttribute('aria-expanded') === 'true';
      if (abierta) { E.filas.delete(i); E.filas.add(-1 - i); } else { E.filas.add(i); E.filas.delete(-1 - i); }
    } else if (d.mas) E.tandas[d.mas] = (E.tandas[d.mas] || 0) + 1;
    else if (d.cat !== undefined) E.celda = [d.cat, d.con];
    else if ('conceptos' in d) E.todosLosConceptos = true;
    else if ('quitar' in d) {
      input.value = E.busca = '';
      Object.assign(E.f, { categoria: '', concepto: '', respuesta: '' });
      barra.querySelectorAll('[data-filtro]').forEach(s => { s.value = E.f[s.dataset.filtro]; });
    } else return;
    pintar();
  });
  panel.querySelector('.casos').addEventListener('change', async (e) => {
    const { filtro: campo, k } = e.target.dataset;
    if (campo) { E.f[campo] = e.target.value; E.tandas.todo = 0; pintar(); return; }
    if (!k || !e.target.matches('.casos__responder')) return;
    const n = Number(k.slice(1)), opcion = e.target.value;
    if (k[0] === 'l') {
      const suyas = P.filas.filter(x => x.quien === k.slice(1) && x.claves.length).map(x => x.claves);
      if (!await resp.guardar(ds => conRespuestaDeFilas(ds, id, suyas, opcion))) pintar();
      return;
    }
    const claves = k[0] === 'r' ? P.filas.find(x => x.i === n).claves
      : P.categorias.filter(c => c.marcada && c.filas.some(x => x.claves.length))[n].filas.filter(x => x.claves.length).map(x => x.claves);
    if (!await resp.guardar(ds => (k[0] === 'r' ? conRespuestaDeFila : conRespuestaDeCategoria)(ds, id, claves, opcion))) pintar();
  });
  input.addEventListener('input', () => { E.busca = input.value.trim(); E.cerradas.clear(); E.tandas = {}; pintar(); });
  forma.alCambiar(pintar);
  resp?.alCambiar(pintar);
  pintar();
}
