// formaDeDiferencias.js — Dónde caen las diferencias y qué forma tienen. Va plegado al pie de los motivos (D-138).
//
//   · El mapa: un cuadradito por legajo, en orden de número. Si los de un motivo caen seguidos, vale la pena buscar una
//     carga en común; en una lista eso no se ve.
//   · La radiografía: cada diferencia según el importe del que sale. Puntos en una línea inclinada son un porcentaje, en
//     una línea horizontal un importe fijo, y sueltos, casos individuales.
//
// Los dos siguen al motivo elegido arriba. No calculan nada: dibujan los casos que ya armó js/controls/motivos.js.

import { formatAmount } from '../utils/currency.js';
import { difDeCaso } from '../controls/motivos.js';

const esc = (str) => String(str ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ent = (n) => Number(n).toLocaleString('es-AR');
const conSigno = (v) => `${v > 0 ? '+' : ''}${formatAmount(v)}`;

/** Con más cuadraditos que esto el mapa deja de leerse y pesa. */
const MAX_MAPA = 2500;
/** Con menos puntos que esto no hay forma que ver. */
const MIN_PUNTOS = 3;
/** Un importe del eje, corto: "1,5 M" · "250 mil" · "80". */
export function importeCorto(v) {
  const a = Math.abs(v), s = v < 0 ? '−' : '';
  const n = (x) => x.toLocaleString('es-AR', { maximumFractionDigits: 1 });
  return s + (a >= 1e6 ? `${n(a / 1e6)} M` : a >= 1e3 ? `${n(a / 1e3)} mil` : n(a));
}

/** Los cortes redondos de un eje, entre 3 y 6. */
export function cortesDelEje(min, max) {
  if (!(max > min)) return [min];
  const bruto = (max - min) / 4, base = 10 ** Math.floor(Math.log10(bruto));
  const paso = [1, 2, 2.5, 5, 10].map(m => m * base).find(p => p >= bruto);
  const out = [];
  for (let v = Math.ceil(min / paso) * paso; v <= max + paso * 1e-9; v += paso) out.push(Math.abs(v) < paso * 1e-9 ? 0 : v);
  return out;
}

/**
 * ¿Los casos caen seguidos en la nómina? Se mira la posición en la lista y no el número de legajo: entre el 1100 y el
 * 1200 puede no haber nadie.
 * @returns {null | { juntos:boolean, desde:string, hasta:string, n:number }}
 */
export function dondeCaen(nomina, claves) {
  const pos = [...new Set(claves)].map(k => nomina.indexOf(k)).filter(i => i >= 0).sort((a, b) => a - b);
  if (pos.length < 3) return null;
  const ancho = pos.at(-1) - pos[0] + 1;
  // Si el motivo abarca a casi todos, que estén seguidos no dice nada.
  return { juntos: ancho <= pos.length * 1.5 && ancho <= nomina.length * 0.6, desde: nomina[pos[0]], hasta: nomina[pos.at(-1)], n: pos.length };
}

/**
 * Cuánto pesa la diferencia de cada uno contra las demás del mismo control: chica (1), mediana (2) o grande (3), un tercio
 * de los casos en cada una. Los pesos y los días se comparan cada uno con los suyos; quien tiene de los dos toma la mayor.
 * @returns {Map<string, {fuerza:number, difs:[string, number|null][]}>}
 */
export function intensidades(casos, medida = () => '') {
  const porMedida = new Map();
  for (const c of casos) {
    const k = medida(c), d = difDeCaso(c);
    if (!porMedida.has(k)) porMedida.set(k, new Map());
    const m = porMedida.get(k), antes = m.get(c.key) ?? null;
    m.set(c.key, d === null ? antes : (antes ?? 0) + Math.abs(d));
  }
  const out = new Map();
  for (const [k, difs] of porMedida) {
    const orden = [...difs.values()].filter(v => v !== null).sort((a, b) => a - b);
    const t1 = orden[Math.floor(orden.length / 3)], t2 = orden[Math.floor(orden.length * 2 / 3)];
    for (const [key, v] of difs) {
      const f = v === null || orden[0] === orden.at(-1) ? 3 : v < t1 ? 1 : v < t2 ? 2 : 3;
      const o = out.get(key) || { fuerza: 0, difs: [] };
      o.fuerza = Math.max(o.fuerza, f);
      o.difs.push([k, v]);
      out.set(key, o);
    }
  }
  return out;
}

/** "diferencia de 1.000,00 · Horas 50 % (cantidad): 3,00" */
export function textoDeDifs(difs) {
  const con = difs.filter(([, v]) => v !== null);
  return con.length ? con.map(([k, v]) => (k ? `${k}: ${formatAmount(v)}` : `diferencia de ${formatAmount(v)}`)).join(' · ') : 'con diferencia';
}

const nombreDe = (key) => key.split('|').filter(Boolean).reverse().join(' · ');

/**
 * @param {HTMLElement} host
 * @param {object} opts
 * @param {object[]} opts.items       los motivos y los sueltos, como los arma motivosPanel.js
 * @param {string[]|null} opts.nomina  todas las claves, en orden; `null` si el control no las guarda
 * @param {{one:string,many:string}} opts.unidad
 * @param {{a:string,b:string}} opts.lados  los nombres de los dos importes, ya como encabezado
 * @param {(caso:object)=>string} [opts.medida]  en qué se mide cada diferencia, si no son todas en pesos (motivos.js)
 * @param {(id:string)=>void} [opts.onCaso]
 * @returns {null | { elegir:(id:string)=>void }}  `null` si no hay nada que dibujar
 */
export function renderFormaDeDiferencias(host, { items, nomina, unidad, lados, medida, onCaso }) {
  const casos = items.flatMap(m => m.casos);
  const conMapa = !!nomina && nomina.length <= MAX_MAPA;
  const puntos = items.flatMap(m => m.casos.map(c => ({ c, m, x: c.a ?? null, y: difDeCaso(c) })))
    .filter(p => p.x !== null && p.y !== null && Number.isFinite(p.x));
  // Un gráfico es de un concepto solo: los días y los pesos no comparten eje.
  const porConcepto = new Map();
  for (const p of puntos) {
    const k = p.c.concepto || '';
    if (!porConcepto.has(k)) porConcepto.set(k, []);
    porConcepto.get(k).push(p);
  }
  const conceptos = [...porConcepto].filter(([, ps]) => ps.length >= MIN_PUNTOS).sort((a, b) => b[1].length - a[1].length).map(([k]) => k);
  if (!conMapa && !conceptos.length) return null;

  let elegido = items[0].id;
  let concepto = conceptos[0];

  const difDe = intensidades(casos, medida);
  const hayChicas = [...difDe.values()].some(d => d.fuerza < 3);

  host.innerHTML = `
    <details class="forma">
      <summary>${esc([conMapa ? 'Dónde caen' : '', conceptos.length ? 'qué forma tienen' : ''].filter(Boolean).join(' y ').replace(/^./, c => c.toUpperCase()))}</summary>
      <p class="forma__ayuda">Tocá un motivo de arriba para resaltarlo.</p>
      ${conMapa ? `
        <h4 class="forma__titulo">${esc(`Los ${ent(nomina.length)} ${unidad.many}, uno por cuadradito`)}</h4>
        <div class="forma__mapa"></div>
        <div class="forma__ley"><span><i class="forma__c"></i>Sin marcar</span>${hayChicas
          ? '<span><i class="forma__c forma__c--1"></i>Diferencia chica</span><span><i class="forma__c forma__c--3"></i>Grande</span>'
          : '<span><i class="forma__c forma__c--3"></i>Con diferencia</span>'}</div>
        <p class="forma__lectura" data-lectura-mapa></p>` : ''}
      ${conceptos.length ? `
        <h4 class="forma__titulo">Cada diferencia, según el importe del que sale</h4>
        <p class="forma__ayuda">Puntos en una línea inclinada: es un porcentaje. En una línea horizontal: un importe fijo. Desparramados: casos individuales.</p>
        ${conceptos.length > 1 ? `<div class="forma__conceptos" role="group" aria-label="Concepto del gráfico">${conceptos.map(k =>
          `<button type="button" class="legxctrl__chip" data-concepto="${esc(k)}">${esc(k)}</button>`).join('')}</div>` : ''}
        <svg class="forma__puntos" role="img"></svg>` : ''}
    </details>`;
  const det = host.querySelector('details'), mapa = host.querySelector('.forma__mapa'), svg = host.querySelector('svg');
  const ultimo = () => items.find(m => m.id === elegido);

  function pintarMapa() {
    if (!mapa) return;
    const m = ultimo(), dentro = new Set(m.casos.map(c => c.key));
    mapa.classList.add('forma__mapa--sel');
    mapa.innerHTML = nomina.map(k => {
      if (!difDe.has(k)) return `<i class="forma__c" title="${esc(`${nombreDe(k)}: sin marcar`)}"></i>`;
      const d = difDe.get(k);
      return `<i class="forma__c forma__c--${d.fuerza}${dentro.has(k) ? ' forma__c--on' : ''}" title="${esc(`${nombreDe(k)}: ${textoDeDifs(d.difs)}`)}"></i>`;
    }).join('');
    const r = m.suelto ? null : dondeCaen(nomina, [...dentro]);
    host.querySelector('[data-lectura-mapa]').innerHTML = !r ? ''
      : r.juntos ? `<strong>Están juntos:</strong> ${esc(`los ${ent(r.n)} de «${m.titulo}» caen entre ${nombreDe(r.desde)} y ${nombreDe(r.hasta)}. Buscá qué tienen en común, por ejemplo la fecha de ingreso o una carga masiva.`)}`
        : `<strong>Están repartidos</strong> ${esc(`entre ${nombreDe(r.desde)} y ${nombreDe(r.hasta)}: el orden de los ${unidad.many} no explica este motivo.`)}`;
  }

  function pintarPuntos() {
    if (!svg) return;
    host.querySelectorAll('[data-concepto]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.concepto === concepto)));
    const ps = porConcepto.get(concepto);
    const W = svg.clientWidth || 700, H = 300, der = W < 560 ? 12 : 92, izq = 8, arr = 14, aba = 40;
    const xs = ps.map(p => p.x), ys = ps.map(p => p.y).concat(0);
    const margen = (a, b) => ((b - a) || Math.abs(b) || 1) * 0.06;
    const [x0, x1] = [Math.min(...xs), Math.max(...xs)], [y0, y1] = [Math.min(...ys), Math.max(...ys)];
    const mx = margen(x0, x1), my = margen(y0, y1);
    const X = (v) => izq + 8 + (v - x0 + mx) / (x1 - x0 + 2 * mx) * (W - izq - der - 16);
    const Y = (v) => arr + (y1 + my - v) / (y1 - y0 + 2 * my) * (H - arr - aba);
    const lineas = cortesDelEje(y0 - my, y1 + my).map(v => `<line x1="${izq}" x2="${W - der}" y1="${Y(v)}" y2="${Y(v)}" class="forma__eje${v ? '' : ' forma__eje--cero'}"/>
      <text x="${izq}" y="${Y(v) - 4}">${v ? importeCorto(v) : '0, coinciden'}</text>`).join('');
    const abajo = cortesDelEje(x0, x1).filter((_, i, l) => W >= 560 || l.length < 4 || i % 2 === 0).map(v => `<text x="${X(v)}" y="${H - 20}" text-anchor="middle">${importeCorto(v)}</text>`).join('');
    // La recta de cada motivo de este concepto: la diferencia es a − b, y b = a / razón.
    const rectas = items.filter(m => !m.suelto && (m.conceptos || ['']).includes(concepto) && !m.negativos).map(m => {
      const f = m.tipo === 'porcentaje' ? (x) => x * (1 - 1 / m.razon) : m.tipo === 'importe' ? () => m.importe : null;
      const suyos = f ? ps.filter(p => p.m.id === m.id).map(p => p.x) : [];
      if (suyos.length < 2) return '';
      const a = Math.min(...suyos), b = Math.max(...suyos), on = m.id === elegido;
      return `<line x1="${X(a)}" y1="${Y(f(a))}" x2="${X(b)}" y2="${Y(f(b))}" class="forma__recta${on ? ' forma__recta--on' : ''}"/>
        ${on && W >= 560 ? `<text x="${X(b) + 10}" y="${Y(f(b)) + 4}" class="forma__rotulo">${esc(m.valor)}</text>` : ''}`;
    }).join('');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('height', H);
    svg.setAttribute('aria-label', `Diferencia de cada ${unidad.one} según el importe de ${lados.a}. Los importes están en la tabla de cada motivo.`);
    svg.innerHTML = lineas + abajo + rectas + [...ps].sort((p, q) => (p.m.id === elegido) - (q.m.id === elegido)).map(p => `
      <circle cx="${X(p.x)}" cy="${Y(p.y)}" r="5" class="forma__p${p.m.id === elegido ? ' forma__p--on' : ''}" data-caso="${esc(p.c.id)}"><title>${esc(`${p.c.id}${p.c.nombre ? ` · ${p.c.nombre}` : ''}
${lados.a}: ${formatAmount(p.x)}
Diferencia: ${conSigno(p.y)}`)}</title></circle>`).join('')
      + `<text x="${W - der}" y="${H - 3}" text-anchor="end">${esc(`Importe: ${lados.a}`)}</text>`;
  }

  det.addEventListener('toggle', () => { if (det.open) { pintarMapa(); pintarPuntos(); } });
  if (svg && typeof ResizeObserver !== 'undefined') {
    let ancho = 0;
    new ResizeObserver(() => { if (det.open && svg.clientWidth !== ancho) { ancho = svg.clientWidth; pintarPuntos(); } }).observe(det);
  }
  host.addEventListener('click', (e) => {
    const k = e.target.closest('[data-concepto]');
    if (k) { concepto = k.dataset.concepto; pintarPuntos(); return; }
    const c = e.target.closest('circle[data-caso]');
    if (c && onCaso) { e.stopPropagation(); onCaso(c.dataset.caso); }
  });
  return {
    elegir(id) {
      elegido = id;
      const suyo = (ultimo().conceptos || []).find(k => conceptos.includes(k));
      if (suyo !== undefined) concepto = suyo;
      if (det.open) { pintarMapa(); pintarPuntos(); }
    },
  };
}
