// vistasPropias.js — El dibujo de lo que se mira distinto según qué cruza el control (D-160). Los datos los arma
// js/controls/vistasPropias.js; acá no se suma nada.

import { formatAmount } from '../utils/currency.js';
import { periodToLabel } from '../utils/dates.js';
import { fichaDeEntrega } from '../controls/fichaDeEntrega.js';
import {
  partesDeLaDiferencia, grillaDeCentros, pistasDelAsiento, CONTROLES_DE_ASIENTO,
  franjaDeVariacion, marcadosConCorte, rielDeDotacion, calendarioDe, CONTROLES_CON_FECHAS,
  recorridoDeNovedades, CONTROLES_DE_NOVEDADES,
} from '../controls/vistasPropias.js';
import { mensajeError } from '../utils/mensajeError.js';

const esc = (str) => String(str ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const conSigno = (v) => `${v > 0 ? '+' : ''}${formatAmount(v)}`;
const CONTROLES_POR_CENTRO = ['rend_vs_tabu', 'rend_vs_asiento'];

// ── De dónde sale la diferencia, a su propia escala ──────────────────────────

/** Los renglones uno abajo del otro: cada barra empieza donde terminó la anterior. '' si la diferencia no se puede abrir. */
export function escaleraHtml(controlId, results, bridge, grupo) {
  const d = partesDeLaDiferencia(controlId, results, bridge, grupo);
  if (!d) return '';
  let en = 0;
  const tramos = d.partes.map(p => { const t = { ...p, desde: Math.min(en, en + p.amount), hasta: Math.max(en, en + p.amount) }; en += p.amount; return t; });
  const min = Math.min(0, ...tramos.map(t => t.desde)), max = Math.max(0, ...tramos.map(t => t.hasta));
  const pos = (v) => ((v - min) / (max - min) * 100).toFixed(2);
  const fila = (label, desde, hasta, amount, tono) => `
    <div class="escalera__fila${tono === 'total' ? ' escalera__fila--total' : ''}">
      <span>${esc(label)}</span>
      <span class="escalera__pista"><i class="escalera__b escalera__b--${tono}" style="left:${pos(desde)}%;width:${(pos(hasta) - pos(desde)).toFixed(2)}%"></i></span>
      <span class="escalera__imp">${formatAmount(amount)}</span>
    </div>`;
  return `
    <div class="escalera">
      ${fila('Toda la diferencia', Math.min(0, d.total), Math.max(0, d.total), d.total, 'total')}
      ${tramos.map(t => fila(t.label, t.desde, t.hasta, t.amount, t.tono || (t.amount < 0 ? 'menos' : 'mas'))).join('')}
      <p class="escalera__nota">El dibujo muestra sólo lo que hay entre los dos totales.</p>
    </div>`;
}

// ── Centros de costo ─────────────────────────────────────────────────────────

function renderGrilla(host, g, { onCaso, lados }) {
  const frase = ({ tipo, a, b }) => (tipo === 'centro'
    ? `En <strong>${esc(a.col)}</strong>, lo que hay de más en ${esc(a.nombre)} (${conSigno(a.dif)}) es lo que falta en ${esc(b.nombre)} (${conSigno(b.dif)}). En esa categoría, entre los dos centros cierra: fijate si alguien quedó imputado en el otro.`
    : `En <strong>${esc(a.nombre)}</strong>, lo que hay de más en ${esc(a.col)} (${conSigno(a.dif)}) es lo que falta en ${esc(b.col)} (${conSigno(b.dif)}). Entre las dos categorías cierra: fijate si un concepto quedó en la otra categoría.`);
  host.innerHTML = `
    <div class="motivos__head"><h3 class="motivos__title">Centros de costo con diferencia</h3><p class="motivos__sub">${esc(`${lados.a.replace(/^./, c => c.toUpperCase())} menos ${lados.b}. Tocá un centro para abrir su detalle.`)}</p></div>
    ${g.pares.length ? `<ul class="grilla__pares">${g.pares.slice(0, 5).map(p => `<li>${frase(p)}</li>`).join('')}${g.pares.length > 5 ? `<li>Hay ${g.pares.length - 5} pares más que se compensan: están recuadrados en la tabla.</li>` : ''}</ul>` : ''}
    <div class="grilla__scroll"><table class="grilla">
      <thead><tr><th>Centro de costo</th>${g.columnas.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead>
      <tbody>${g.centros.map(c => `<tr><th><button type="button" class="motivos__caso" data-centro="${esc(c.id)}">${esc(c.nombre)}</button></th>${g.columnas.map(col => {
        const v = g.valor(c.key, col);
        if (v.estado) return `<td class="grilla__ok">${v.estado}</td>`;
        return `<td><span class="grilla__c${g.enPar(v) ? ' grilla__c--par' : ''}">${v.dif === null ? 'sin importe' : v.falta ? `${conSigno(v.dif)}, falta un lado` : conSigno(v.dif)}</span></td>`;
      }).join('')}</tr>`).join('')}</tbody>
    </table></div>
    ${g.deUnArchivo ? `<p class="motivos__sub">${g.deUnArchivo === 1 ? 'Hay 1 centro más que está' : `Hay ${g.deUnArchivo} centros más que están`} en un solo archivo: no tienen con qué compararse y no van en la tabla.</p>` : ''}`;
  host.addEventListener('click', (e) => {
    const b = e.target.closest('[data-centro]');
    if (b) onCaso(b.dataset.centro);
  });
}

// ── Asientos ─────────────────────────────────────────────────────────────────

function renderAsiento(host, d) {
  const LADO = { debe: 'el Debe', haber: 'el Haber' };
  const que = (x) => `${x.que === 'concepto' ? 'el concepto ' : ''}<strong>${esc(x.nombre)}</strong>${x.donde && x.donde !== '0' ? ` (${esc(x.donde)})` : ''}`;
  const lista = (xs, texto) => {
    const ver = xs.slice(0, 3).map(texto);
    return `${ver.join('; ')}${xs.length > 3 ? `; y ${xs.length - 3} más` : ''}`;
  };
  const max = Math.max(d.debe, d.haber);
  const barra = (t, v) => `<span>${t}</span><span class="balanza__pista"><i style="width:${(v / max * 100).toFixed(2)}%"></i>${v < max ? '<i class="balanza__falta"></i>' : ''}</span><span class="escalera__imp">${formatAmount(v)}</span>`;
  const pruebas = [
    ['¿Hay algo por ese importe exacto?', d.exacto, xs => `Sí, en ${LADO[d.mayor]}: ${lista(xs, que)}. Fijate si le falta la contrapartida o si entró dos veces.`],
    ['¿Y por la mitad?', d.mitad, xs => `Sí, en ${LADO[d.mayor]}: ${lista(xs, x => `${que(x)} por ${formatAmount(x.importe)}`)}. Si va del otro lado, el asiento cierra.`],
    ['¿Puede ser un importe con dos dígitos cambiados de lugar?', d.digitos, xs => `Puede ser: ${lista(xs, x => `${que(x)} dice ${formatAmount(x.importe)} y con ${formatAmount(x.seria)} cierra`)}.`],
  ];
  host.innerHTML = `
    <div class="motivos__head"><h3 class="motivos__title">Por qué no cierra</h3><p class="motivos__sub">${`A${d.mayor === 'debe' ? 'l Haber' : 'l Debe'} le faltan <strong>${formatAmount(d.dif)}</strong>. Son las tres pruebas que se hacen con la calculadora; una pista no es la causa.`}</p></div>
    ${d.debe >= 0 && d.haber >= 0 ? `<div class="balanza">${barra('Debe', d.debe)}${barra('Haber', d.haber)}</div>` : `<p class="motivos__sub">Debe ${formatAmount(d.debe)}, Haber ${formatAmount(d.haber)}.</p>`}
    <ul class="pruebas">${pruebas.map(([t, xs, si]) => `<li class="${xs.length ? 'pruebas__si' : ''}"><strong>${t}</strong><br>${xs.length ? si(xs) : 'No.'}</li>`).join('')}</ul>`;
}

// ── Entre períodos ───────────────────────────────────────────────────────────

/** Hasta dónde llega el dibujo de cada lado, en %. */
const TOPES_FRANJA = [20, 30, 40, 50, 75, 100];
const ALTO_FRANJA = 230;
/**
 * El dibujo llega hasta donde está casi toda la nómina: con el borde fijo en 100 % los puntos quedaban amontonados en el
 * centro. El que se va más lejos queda en el borde, con su porcentaje escrito.
 */
export function topeDeFranja(puntos, corte) {
  const vs = puntos.map(p => Math.abs(p.v)).sort((a, b) => a - b);
  const casiTodos = vs[Math.ceil(vs.length * 0.95) - 1] ?? 0;
  return TOPES_FRANJA.find(t => t >= Math.max(casiTodos, corte * 2)) ?? 100;
}

function renderFranja(host, f, { onCaso, onGuardarCorte }) {
  const pct = (v) => `${String(Math.round(v * 100) / 100).replace('.', ',')} %`;
  host.innerHTML = `
    <div class="motivos__head franja__head"><div><h3 class="motivos__title">Variación del neto contra ${esc(periodToLabel(f.mesAnterior).toLowerCase())}</h3>
      <p class="motivos__sub">Cada punto es un legajo. Compara el neto sin retroactivos, anticipos ni conceptos no habituales; si el mes anterior no lo tuvo, el neto entero.</p></div>
      <label class="franja__corte">Avisar si varía más de <input type="number" min="1" max="100" step="0.5" value="${f.corte}"> %</label></div>
    <svg class="franja" height="${ALTO_FRANJA}" role="img"></svg>
    <p class="motivos__sub franja__texto" aria-live="polite"></p>
    <div class="franja__guardar" hidden></div>`;
  const svg = host.querySelector('svg'), input = host.querySelector('input'), guardar = host.querySelector('.franja__guardar');
  const piso = ALTO_FRANJA - 34;
  const alto = (p, i) => 40 + (Math.imul(i + 1, 2654435761) >>> 0) / 4294967296 * (piso - 56);
  const dibujar = () => {
    const corte = Math.min(100, Math.max(0.01, Number(input.value) || f.corte));
    const tope = topeDeFranja(f.puntos, corte);
    const W = svg.clientWidth || 700, X = (v) => 16 + (Math.max(-tope, Math.min(tope, v)) + tope) / (2 * tope) * (W - 32);
    const seVa = { [-1]: f.puntos.some(p => p.v < -tope), 1: f.puntos.some(p => p.v > tope) };
    const marca = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v)} %${Math.abs(v) === tope && seVa[Math.sign(v)] ? (v < 0 ? ' o menos' : ' o más') : ''}`;
    const marcados = new Set(marcadosConCorte(f, corte));
    const rotular = marcados.size <= 8;
    // Los que llevan su número van cada uno a su altura, para que ningún rótulo tape a otro.
    const renglon = new Map(rotular ? [...marcados].sort((a, b) => a.v - b.v).map((p, k) => [p, 30 + (k + 0.5) * (piso - 36) / marcados.size]) : []);
    svg.setAttribute('viewBox', `0 0 ${W} ${ALTO_FRANJA}`);
    svg.setAttribute('aria-label', `Variación del neto de ${f.puntos.length} legajos. ${marcados.size} pasan el corte de ${pct(corte)}.`);
    svg.innerHTML = `<rect x="${X(-corte)}" y="6" width="${X(corte) - X(-corte)}" height="${piso - 6}" rx="6" class="franja__banda"/>`
      + (W < 480 ? [-tope, 0, tope] : [-tope, -tope / 2, 0, tope / 2, tope]).map(v => `<text x="${v === -tope ? 6 : v === tope ? W - 6 : X(v)}" y="${ALTO_FRANJA - 10}" text-anchor="${v === -tope ? 'start' : v === tope ? 'end' : 'middle'}">${marca(v)}</text>`).join('')
      + f.puntos.map((p, i) => ({ p, i })).sort((a, b) => marcados.has(a.p) - marcados.has(b.p)).map(({ p, i }) => {
        const on = marcados.has(p), y = renglon.get(p) ?? alto(p, i);
        return `<circle cx="${X(p.v)}" cy="${y}" r="${on ? 7 : 5}" class="franja__p${on ? ' franja__p--on' : ''}" data-caso="${esc(p.id)}"><title>${esc(`${p.id}
Variación: ${p.v > 0 ? '+' : ''}${pct(p.v)}${p.anticipo ? '\nAnticipo descontado sin pagar' : ''}`)}</title></circle>${on && rotular ? `<text x="${X(p.v) + (p.v < 0 ? 12 : -12)}" y="${y + 4.5}" text-anchor="${p.v < 0 ? 'start' : 'end'}" class="franja__leg">${esc(p.id)}${Math.abs(p.v) > tope ? ` (${p.v > 0 ? '+' : ''}${pct(p.v)})` : ''}</text>` : ''}`;
      }).join('');
    const dentro = [...marcados].filter(p => Math.abs(p.v) <= corte).length;
    const fuera = [
      f.sinAnterior && `${f.sinAnterior} sin neto el mes anterior${f.sinAnteriorMarcados ? ` (${f.sinAnteriorMarcados === f.sinAnterior ? 'también hay que mirarlo' + (f.sinAnterior > 1 ? 's' : '') : `${f.sinAnteriorMarcados} para mirar`})` : ''}`,
      f.egresos && `${f.egresos} ${f.egresos === 1 ? 'egreso' : 'egresos'} con liquidación final`].filter(Boolean);
    host.querySelector('.franja__texto').innerHTML = `${esc(`${f.puntos.length.toLocaleString('es-AR')} legajos con neto el mes anterior.`)} <strong>${marcados.size === 1 ? 'Hay que mirar 1' : `Hay que mirar ${marcados.size}`}</strong> con el corte en ${pct(corte)}${dentro ? `, ${dentro === 1 ? 'uno' : dentro} por un anticipo descontado sin pagar` : ''}.${
      fuera.length ? ` Fuera del dibujo: ${fuera.join(' y ')}.` : ''}`;
    guardar.hidden = corte === f.corte;
    guardar.innerHTML = f.cortePorEmpresa
      ? 'Este cliente tiene un corte por empresa: se cambia en Paquete Meta4, en los parámetros del cliente.'
      : `Es una prueba: esta corrida se hizo con ${pct(f.corte)} y no cambia. <button type="button" class="btn btn--sm" data-guardar-corte="${corte}">Usar ${pct(corte)} para este cliente desde la próxima corrida</button>`;
  };
  input.addEventListener('input', dibujar);
  host.addEventListener('click', async (e) => {
    const c = e.target.closest('circle[data-caso]');
    if (c) { onCaso(c.dataset.caso); return; }
    const b = e.target.closest('[data-guardar-corte]');
    if (!b) return;
    b.disabled = true;
    try {
      await onGuardarCorte(Number(b.dataset.guardarCorte));
      guardar.textContent = `Listo: desde la próxima corrida este cliente avisa a partir de ${pct(Number(b.dataset.guardarCorte))}. Queda guardado en este navegador hasta que se publique la configuración.`;
    } catch (err) {
      b.disabled = false;
      guardar.append(` No se pudo guardar. ${mensajeError(err)}`);
    }
  });
  dibujar();
  if (typeof ResizeObserver !== 'undefined') {
    let ancho = svg.clientWidth;
    new ResizeObserver(() => { if (svg.clientWidth && svg.clientWidth !== ancho) { ancho = svg.clientWidth; dibujar(); } }).observe(host);
  }
}

function renderRiel(host, r) {
  const ent = (n) => Math.abs(n).toLocaleString('es-AR');
  host.innerHTML = `
    <div class="motivos__head"><h3 class="motivos__title">La dotación, de un mes al otro</h3>
      <p class="motivos__sub">${r.cierra ? 'La cuenta cierra.' : r.falta ? `<strong>${r.falta > 0 ? `${r.falta === 1 ? 'Se liquidó' : 'Se liquidaron'} ${ent(r.falta)} de más` : `${r.falta === -1 ? 'Falta' : 'Faltan'} liquidar ${ent(r.falta)}`}</strong> contra lo que da la cuenta.`
        : 'El total da igual, pero hay legajos para revisar: uno de más y otro de menos se tapan.'}</p></div>
    <ol class="riel">${r.pasos.map(p => `<li class="${p.tipo ? 'riel__punta' : ''}"><span>${p.tipo ? '' : p.n > 0 ? '+ ' : '− '}${esc(p.label)}</span><strong>${ent(p.n)}</strong></li>`).join('')}</ol>`;
}

// ── Fechas ───────────────────────────────────────────────────────────────────

function renderCalendario(host, c, { onCaso }) {
  const ent = (n) => n.toLocaleString('es-AR');
  const dias = new Map(c.meses.flatMap(m => m.dias).map(d => [d.fecha, d]));
  const nombreMes = (m) => { const t = periodToLabel(m); return t.charAt(0).toUpperCase() + t.slice(1); };
  host.innerHTML = `
    <div class="motivos__head"><h3 class="motivos__title">Cuándo cae cada uno</h3>
      <p class="motivos__sub">${c.meses.some(m => m.dias.some(d => d.eventos.some(e => e.ids.length))) ? 'Tocá un día para ver quiénes son.' : 'Tocá un día para ver qué hay.'}${c.enDiaNoHabil ? ` <strong>${ent(c.enDiaNoHabil)} ${c.enDiaNoHabil === 1 ? 'cae' : 'caen'} en fin de semana o feriado.</strong>` : ''}</p></div>
    <div class="cal__meses">${c.meses.map(m => `
      <div><h4>${esc(nombreMes(m.mes))}</h4><div class="cal">${['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do'].map(d => `<span class="cal__h">${d}</span>`).join('')}${
        m.blancos ? `<span style="grid-column:span ${m.blancos}"></span>` : ''}${m.dias.map(d => {
          const n = d.eventos.reduce((s, e) => s + e.n, 0), clase = `cal__d${d.fin || d.feriado ? ' cal__d--no' : ''}`;
          return n ? `<button type="button" class="${clase} cal__d--v" data-dia="${d.fecha}" aria-pressed="false">${d.dia}<strong>${ent(n)}</strong><small>${esc(d.eventos.length === 1 ? d.eventos[0].que : `${d.eventos.length} tipos`)}</small></button>`
            : `<span class="${clase}">${d.dia}</span>`;
        }).join('')}</div></div>`).join('')}</div>
    <div class="cal__dia" aria-live="polite"></div>
    ${c.sinFecha.length ? `<p class="motivos__sub">Sin un día en el calendario: ${esc(c.sinFecha.map(e => `${ent(e.n)} de «${e.que}»`).join(', '))}. Están en la Planilla.</p>` : ''}
    <p class="escalera__nota">Marca los fines de semana y los feriados de fecha fija. No conoce los trasladables, los puente, Carnaval ni Viernes Santo.</p>`;
  host.addEventListener('click', (e) => {
    const leg = e.target.closest('[data-caso]');
    if (leg) { onCaso(leg.dataset.caso); return; }
    const b = e.target.closest('[data-dia]');
    if (!b) return;
    host.querySelectorAll('[data-dia]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    const d = dias.get(b.dataset.dia);
    host.querySelector('.cal__dia').innerHTML = `<h4>${esc(d.fecha.split('-').reverse().join('/'))}${d.feriado ? ' · feriado' : d.fin ? ' · fin de semana' : ''}</h4>
      <ul>${d.eventos.map(x => `<li><strong>${ent(x.n)}</strong> ${esc(x.que)}${x.importe !== null ? `, ${formatAmount(x.importe)}` : ''}${
        x.ids.length ? `: ${x.ids.slice(0, 40).map(id => `<button type="button" class="motivos__caso" data-caso="${esc(id)}">${esc(id)}</button>`).join(', ')}${x.ids.length > 40 ? ` y ${ent(x.ids.length - 40)} más en la Planilla` : ''}` : ''}</li>`).join('')}</ul>`;
  });
}

// ── El recorrido de una novedad ──────────────────────────────────────────────

/** Con más cuadraditos que esto por paso, quedan sólo los números. */
const MAX_CUADRADOS = 1500;

function renderRecorrido(host, r, { onCaso }) {
  const ent = (n) => n.toLocaleString('es-AR');
  const clase = (estados, i) => (estados[i] ? '' : estados[i] === null ? 'recorrido__c--nose' : i && !estados[i - 1] ? 'recorrido__c--antes' : 'recorrido__c--falta');
  const DICE = { '': 'sí', 'recorrido__c--nose': 'no se pudo ver', 'recorrido__c--antes': 'no: se quedó en el paso anterior', 'recorrido__c--falta': 'no' };
  host.innerHTML = `
    <div class="motivos__head"><h3 class="motivos__title">El recorrido de cada novedad</h3>
      <p class="motivos__sub">Cada cuadradito es una novedad de un legajo, en el mismo lugar en todos los pasos.</p></div>
    <div class="recorrido">${r.pasos.map((p, i) => `
      <div class="recorrido__paso"><h4>${esc(p.label)}</h4><strong>${ent(p.n)}</strong>${r.novedades.length <= MAX_CUADRADOS ? `
        <div class="forma__mapa" aria-hidden="true">${r.novedades.map(x => { const c = clase(x.estados, i); return `<i class="recorrido__c ${c}" title="${esc(`${x.id} · ${x.concepto}\n${p.label}: ${DICE[c]}`)}"></i>`; }).join('')}</div>` : ''}</div>`).join('')}</div>
    ${r.grupos.length ? `<div class="recorrido__chips">${r.grupos.map((g, i) => `<button type="button" class="results-chip" data-grupo="${i}" aria-pressed="false">${esc(g.que)}: <strong>${ent(g.casos.length)}</strong></button>`).join('')}</div>
    <div class="cal__dia" aria-live="polite"></div>` : r.notas.length ? '' : '<p class="motivos__sub">Ninguna se perdió en el camino.</p>'}
    ${r.notas.map(t => `<p class="escalera__nota">${esc(t)}</p>`).join('')}`;
  const ver = (i) => {
    host.querySelectorAll('[data-grupo]').forEach(b => { b.setAttribute('aria-pressed', String(Number(b.dataset.grupo) === i)); b.classList.toggle('results-chip--active', Number(b.dataset.grupo) === i); });
    const porConcepto = new Map();
    for (const c of r.grupos[i].casos) porConcepto.set(c.concepto, [...(porConcepto.get(c.concepto) || []), c.id]);
    host.querySelector('.cal__dia').innerHTML = `<ul>${[...porConcepto].sort((a, b) => b[1].length - a[1].length).map(([c, ids]) => `<li><strong>${ent(ids.length)}</strong> ${esc(c)}: ${
      ids.slice(0, 20).map(id => `<button type="button" class="motivos__caso" data-caso="${esc(id)}">${esc(id)}</button>`).join(', ')}${ids.length > 20 ? ` y ${ent(ids.length - 20)} más en la Planilla` : ''}</li>`).join('')}</ul>`;
  };
  host.addEventListener('click', (e) => {
    const caso = e.target.closest('[data-caso]'), grupo = e.target.closest('[data-grupo]');
    if (caso) onCaso(caso.dataset.caso);
    else if (grupo) ver(Number(grupo.dataset.grupo));
  });
  if (r.grupos.length) ver(0);
}

// ── Antes de mandar el archivo ───────────────────────────────────────────────

function renderEntrega(host, f, { onArchivo }) {
  const PUNTO = { ok: ['ok', 'Bien'], warn: ['warn', 'Para mirar'], info: ['neutral', 'Dato'] };
  host.innerHTML = `
    <div class="motivos__head franja__head"><div><h3 class="motivos__title">Antes de mandarlo</h3>
      <p class="motivos__sub">${f.paraMirar ? `<strong>Hay ${f.paraMirar === 1 ? '1 punto' : `${f.paraMirar} puntos`} para mirar.</strong>` : 'De lo que revisa la app, no quedó nada para mirar.'}</p></div>
      <button type="button" class="btn btn--ghost btn--sm" data-archivo>Ver el archivo y bajarlo</button></div>
    <ul class="entrega">${f.puntos.map(p => `<li><span class="status-dot status-dot--${PUNTO[p.tono][0]}" role="img" aria-label="${PUNTO[p.tono][1]}"></span><span>${esc(p.que)}</span><strong>${esc(p.valor)}</strong></li>`).join('')}</ul>`;
  host.querySelector('[data-archivo]').addEventListener('click', onArchivo);
}

/** Dos vistas en el mismo lugar, una abajo de la otra. */
const juntas = (a, b) => (a && b ? (host, opts) => {
  for (const vista of [a, b]) { const d = document.createElement('div'); d.className = 'vista-doble'; host.append(d); vista(d, opts); }
} : a || b);

/**
 * La vista propia de un control, o `null` si no tiene una que sume algo en esta corrida.
 * @param {Map<string, object>} [resultados]  los de toda la corrida: el recorrido de las novedades une más de un control
 * @param {object} [summary]  el `summarize` del control, para la ficha de los que arman un archivo
 * @returns {null | ((host:HTMLElement, opts:{onCaso:(id:string)=>void, onArchivo:()=>void, onGuardarCorte:(pct:number)=>Promise<void>}) => void)}
 */
export function vistaPropiaDe(controlId, results, grupo, resultados = new Map([[controlId, results]]), summary = null) {
  const f = fichaDeEntrega(controlId, results, summary);
  return juntas(f && ((host, opts) => renderEntrega(host, f, opts)), vistaDelCruce(controlId, results, grupo, resultados));
}

function vistaDelCruce(controlId, results, grupo, resultados) {
  if (!results || results.error) return null;
  if (CONTROLES_DE_ASIENTO.includes(controlId)) {
    const d = pistasDelAsiento(controlId, results);
    return d && ((host) => renderAsiento(host, d));
  }
  if (CONTROLES_POR_CENTRO.includes(controlId) && grupo) {
    const g = grillaDeCentros(controlId, results, grupo);
    return g && ((host, { onCaso }) => renderGrilla(host, g, { onCaso, lados: grupo.lados }));
  }
  if (controlId === 'm4p_netos') {
    const f = franjaDeVariacion(results);
    return f && ((host, opts) => renderFranja(host, f, opts));
  }
  if (controlId === 'm4p_dotacion') {
    const r = rielDeDotacion(results);
    return r && ((host) => renderRiel(host, r));
  }
  if (CONTROLES_CON_FECHAS.includes(controlId)) {
    const c = calendarioDe(controlId, results);
    return c && ((host, opts) => renderCalendario(host, c, opts));
  }
  if (CONTROLES_DE_NOVEDADES.includes(controlId)) {
    const r = recorridoDeNovedades(controlId, resultados);
    return r && ((host, opts) => renderRecorrido(host, r, opts));
  }
  return null;
}
