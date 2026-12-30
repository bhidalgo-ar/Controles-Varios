// analisisDelControl.js — Los gráficos de un control: de dónde sale la diferencia, para qué lado, qué tan grande es cada una y cómo
// venía. Van plegados en su «Planilla completa» (D-235). Ninguno calcula nada: dibujan lo que el control publicó en
// `summary.resumen` (js/controls/resumenStats.js). Lo que no tiene dato se omite entero: `null` no es `0`.

import { computeSemaforoStatus } from '../controls/semaforo.js';
import { formatAmount } from '../utils/currency.js';
import { periodToShortLabel } from '../utils/dates.js';
import { escaleraHtml } from './vistasPropias.js';
import { fmtUnitCount, fmtInt, fmtPct1, fmtPct2, fmtThreshold } from './unidades.js';

const esc = (str) => String(str ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * @param {object} item  `{ row, ctrl, summary, tier, motivos }`, como los arma controlsResults.js
 * @param {object} opts
 * @param {number} opts.thresholdPct  el corte del semáforo de este cliente
 * @param {object[]} [opts.historia]  `[{ period, pctDiff, tier }]` de los meses anteriores
 * @param {string} [opts.period]      el período de la corrida, para la última barra
 * @returns {string} '' si no hay nada que dibujar
 */
export function analisisHtml(item, { thresholdPct, historia = [], period = null }) {
  const { row: { controlId, results }, summary: { unit, resumen, unitsWithDiff } } = item;
  const fila = (clase, xs) => (xs.some(Boolean) ? `<div class="rsm-row rsm-row--${clase}">${xs.join('')}</div>` : '');
  const cortes = [
    buildBucketsCardHtml(resumen?.diffBuckets, unit, controlId),
    buildGroupCardHtml(resumen?.byGroup?.empresa, unit, thresholdPct, controlId),
    buildCauseCardHtml(resumen?.byCause, resumen?.unidentifiedCause, unit, controlId),
  ].filter(Boolean);
  // El puente de un control del paquete son sus conteos, que ya están arriba.
  return fila('money', [item.ctrl.paquete ? '' : buildBridgeHtml(resumen?.bridge, escaleraHtml(controlId, results, resumen?.bridge, item.motivos)), buildSidesHtml(resumen?.diffSigned, unit)])
    + fila(`cuts rsm-row--cuts-${cortes.length}`, cortes)
    + fila('tail', [buildHistoryCardHtml(buildHistorySeries(item, historia, period), thresholdPct),
      buildTopUnitsCardHtml(resumen?.topUnits, unit, controlId, unitsWithDiff || 0)]);
}

const BRIDGE_TONES = new Set(['ink', 'accent', 'error', 'warn', 'neutral']);

const bridgeTone = (tone) => (BRIDGE_TONES.has(tone) ? tone : 'ink');

function buildBridgeHtml(bridge, escalera = '') {
  if (!bridge || !Array.isArray(bridge.steps) || bridge.steps.length === 0) return '';

  const steps = bridge.steps.filter(s => s && typeof s.amount === 'number' && Number.isFinite(s.amount));
  if (steps.length === 0) return '';

  const counts = bridge.kind === 'counts';
  const value  = (n) => (counts ? fmtInt(n) : `$ ${formatAmount(n)}`);

  return `
    <section class="rsm-card rsm-card--bridge">
      <h3 class="rsm-card__title">${esc(bridge.title || 'De dónde sale la diferencia')}</h3>
      <div class="rsm-bridge">
        ${steps.map(s => `
          <div class="rsm-bridge__step rsm-bridge__step--${esc(bridgeTone(s.tone))}">
            <span class="rsm-bridge__label">${esc(s.label)}</span>
            <span class="rsm-bridge__amount">${esc(value(s.amount))}</span>
            ${s.note ? `<span class="rsm-bridge__note">${esc(s.note)}</span>` : ''}
          </div>
        `).join('')}
      </div>
      ${escalera || buildProportionHtml(bridge.proportion, counts)}
      ${bridge.uncompared ? `
        <p class="rsm-bridge__uncompared">
          <strong>${esc(bridge.uncompared.label)}</strong>
          ${esc(value(bridge.uncompared.amount))}
          — queda fuera de la diferencia: no tuvo contra qué compararse.
        </p>
      ` : ''}
    </section>
  `;
}

/**
 * La barra de proporción: lo que pone la cifra en escala (8,4 M sobre 402 M).
 * Los tramos vienen del control, con su tono; el rótulo también, porque cada
 * familia de puente mide lo suyo contra lo suyo.
 */
function buildProportionHtml(prop, counts) {
  if (!prop || !Array.isArray(prop.parts)) return '';
  const parts = prop.parts.filter(p => p && typeof p.amount === 'number' && Math.abs(p.amount) > 0);
  if (parts.length === 0) return '';
  const total = parts.reduce((s, p) => s + Math.abs(p.amount), 0);
  if (total <= 0) return '';

  return `
    <div class="rsm-prop">
      <div class="rsm-prop__bar">
        ${parts.map(p => `
          <div class="rsm-prop__seg rsm-prop__seg--${esc(bridgeTone(p.tone))}"
               style="width:${fmtPct2((Math.abs(p.amount) / total) * 100)}%;"
               ${p.label ? `title="${esc(`${p.label}: ${counts ? fmtInt(p.amount) : `$ ${formatAmount(p.amount)}`}`)}"` : ''}></div>
        `).join('')}
      </div>
      ${prop.note ? `<p class="rsm-prop__note">${esc(prop.note)}</p>` : ''}
    </div>
  `;
}

function buildSidesHtml(diffSigned, unit) {
  if (!diffSigned) return '';
  const { over, under } = diffSigned;
  if (!over && !under) return '';

  const max = Math.max(over?.amount || 0, under?.amount || 0);
  if (max <= 0) return '';

  const row = (side, fallbackLabel, tone) => {
    if (!side || !side.units) return '';
    return `
      <div class="rsm-side">
        <div class="rsm-side__head">
          <span class="rsm-side__label">${esc(side.label || fallbackLabel)}</span>
          <span class="rsm-side__amount">$ ${formatAmount(side.amount)}</span>
        </div>
        <div class="rsm-side__track">
          <div class="rsm-side__fill rsm-side__fill--${esc(tone)}" style="width:${fmtPct2((side.amount / max) * 100)}%;"></div>
        </div>
        <div class="rsm-side__note">
          ${esc(fmtUnitCount(side.units, unit))}${side.note ? esc(` · ${side.note}`) : ''}
        </div>
      </div>
    `;
  };

  const neto  = (over?.amount || 0) - (under?.amount || 0);
  const bruto = (over?.amount || 0) + (under?.amount || 0);

  return `
    <section class="rsm-card rsm-card--sides">
      <h3 class="rsm-card__title">Para qué lado</h3>
      ${row(over,  'De más',  'error')}
      ${row(under, 'De menos', 'warn')}
      <div class="rsm-side__foot">
        <div><span class="rsm-side__foot-label">Neto</span><span class="rsm-side__foot-value">$ ${formatAmount(neto)}</span></div>
        <div><span class="rsm-side__foot-label">Bruto</span><span class="rsm-side__foot-value">$ ${formatAmount(bruto)}</span></div>
      </div>
    </section>
  `;
}

/** El rótulo de un tramo de magnitud: "≥ 500.000" · "100.000 – 500.000". */
function bucketLabel(b) {
  if (b.max === null || b.max === undefined) return `≥ ${formatAmount(b.min)}`;
  return `${formatAmount(b.min)} – ${formatAmount(b.max)}`;
}

function buildBucketsCardHtml(buckets, unit, controlId) {
  if (!Array.isArray(buckets) || buckets.length === 0) return '';
  const maxAmount = buckets.reduce((m, b) => Math.max(m, b.amount), 0);
  const totalUnits  = buckets.reduce((s, b) => s + b.units, 0);
  const totalAmount = buckets.reduce((s, b) => s + b.amount, 0);
  if (maxAmount <= 0) return '';

  // La concentración, que es aritmética: los tramos más grandes que hacen falta
  // para llegar al 80 % de la plata. Si con eso ya entraron todos los casos, la
  // frase no dice nada y no se escribe.
  let acumUnits = 0, acumAmount = 0, cortes = 0;
  for (const b of buckets) {
    cortes++;
    acumUnits += b.units;
    acumAmount += b.amount;
    if (acumAmount >= totalAmount * 0.8) break;
  }
  const concentra = cortes < buckets.length && acumUnits < totalUnits
    ? `${esc(fmtUnitCount(acumUnits, unit))} (${fmtPct1((acumUnits / totalUnits) * 100)} % de los casos) `
      + `concentran el ${fmtPct1((acumAmount / totalAmount) * 100)} % de la plata. Empezá por esos.`
    : null;

  return `
    <section class="rsm-card rsm-cut">
      <h3 class="rsm-card__title">Qué tan grande es cada una</h3>
      ${buckets.map(b => `
        <div class="rsm-cut__row" ${controlId ? `data-hero-detail="${esc(controlId)}" data-hero-prefilter="conDif" role="button" tabindex="0"` : ''}>
          <div class="rsm-cut__head">
            <span class="rsm-cut__label">${esc(bucketLabel(b))}</span>
            <span class="rsm-cut__value">${esc(fmtUnitCount(b.units, unit))} · ${formatAmount(b.amount)}</span>
          </div>
          <div class="rsm-cut__track">
            <div class="rsm-cut__fill" style="width:${fmtPct2((b.amount / maxAmount) * 100)}%;"></div>
          </div>
        </div>
      `).join('')}
      ${concentra ? `<p class="rsm-cut__conclusion">${concentra}</p>` : ''}
    </section>
  `;
}

function buildGroupCardHtml(groups, unit, thresholdPct, controlId) {
  if (!Array.isArray(groups) || groups.length === 0) return '';
  const maxAmount = groups.reduce((m, g) => Math.max(m, g.amount), 0);
  const maxUnits  = groups.reduce((m, g) => Math.max(m, g.units), 0);
  if (maxAmount <= 0 && maxUnits <= 0) return '';
  // Sin signo (S=no del mapa, ej. novedades_importador) no hay plata que pesar:
  // la barra se escala por UNIDADES y el importe no se muestra — mostrar "$
  // 0,00" ahí sería un dato falso, no la ausencia del dato.
  const porMonto = maxAmount > 0;

  const enRojo = groups.filter(g => g.unitsTotal
    && computeSemaforoStatus(g.units, g.unitsTotal, thresholdPct) === 'error').length;

  return `
    <section class="rsm-card rsm-cut">
      <h3 class="rsm-card__title">En qué empresa</h3>
      ${groups.map(g => {
        const tier = g.unitsTotal ? computeSemaforoStatus(g.units, g.unitsTotal, thresholdPct) : null;
        const pct  = g.unitsTotal ? (g.units / g.unitsTotal) * 100 : null;
        return `
        <div class="rsm-cut__row" ${controlId ? `data-hero-detail="${esc(controlId)}" data-hero-search="${g.key}" role="button" tabindex="0"` : ''}>
          <div class="rsm-cut__head">
            <span class="rsm-cut__label rsm-cut__label--strong">${g.key}</span>
            ${pct === null ? '' : `<span class="rsm-cut__value rsm-cut__value--${esc(tier)}">${fmtPct1(pct)} %</span>`}
          </div>
          <div class="rsm-cut__track">
            <div class="rsm-cut__fill" style="width:${fmtPct2((porMonto ? g.amount / maxAmount : g.units / maxUnits) * 100)}%;"></div>
          </div>
          <div class="rsm-cut__sub">
            ${g.unitsTotal ? esc(`${fmtInt(g.units)} de ${fmtUnitCount(g.unitsTotal, unit)}`) : esc(fmtUnitCount(g.units, unit))}
            ${porMonto ? ` · ${formatAmount(g.amount)}` : ''}
          </div>
        </div>`;
      }).join('')}
      ${enRojo > 0 ? `
        <p class="rsm-cut__conclusion">
          ${enRojo === groups.length && groups.length > 1
            ? `Las ${fmtInt(enRojo)} están arriba del corte de rojo (${fmtThreshold(thresholdPct)} %).`
            : `${fmtInt(enRojo)} de ${fmtInt(groups.length)} arriba del corte de rojo (${fmtThreshold(thresholdPct)} %).`}
        </p>
      ` : ''}
    </section>
  `;
}

/**
 * El corte por causa. La banda rayada de "Sin identificar" **no es opcional**
 * cuando la atribución es parcial: un corte que se muestra como si fuera
 * completo sin serlo es el default silencioso de CLAUDE.md, dibujado.
 *
 * Si el control no pudo atribuir NINGUNA causa, la card se reduciría a una sola
 * fila "Sin identificar" y no se renderiza: mejor dos cortes que tres con uno
 * vacío (riesgo 1 del handoff).
 */
function buildCauseCardHtml(byCause, unidentified, unit, controlId) {
  const causes = Array.isArray(byCause) ? byCause : [];
  if (causes.length === 0) return '';

  const rows = [
    ...causes.map(c => ({ ...c, unidentified: false })),
    ...(unidentified ? [{
      key: 'sin-identificar', label: 'Sin identificar', base: null, code: null,
      units: unidentified.units, amount: unidentified.amount, unidentified: true,
    }] : []),
  ];
  const maxAmount = rows.reduce((m, r) => Math.max(m, r.amount), 0);
  if (maxAmount <= 0) return '';

  const conCausa = causes.reduce((s, c) => s + c.units, 0);
  const total    = conCausa + (unidentified?.units || 0);

  return `
    <section class="rsm-card rsm-cut">
      <h3 class="rsm-card__title">Qué rubro la causa</h3>
      ${rows.map(r => `
        <div class="rsm-cut__row${r.unidentified ? ' rsm-cut__row--unident' : ''}"
             ${controlId && !r.unidentified ? `data-hero-detail="${esc(controlId)}" data-hero-prefilter="conDif" role="button" tabindex="0"` : ''}>
          <div class="rsm-cut__head">
            <span class="rsm-cut__label">${r.label}${r.base ? ` <span class="rsm-cut__base">(${esc(r.base)})</span>` : ''}</span>
            <span class="rsm-cut__value">${esc(fmtUnitCount(r.units, unit))} · ${formatAmount(r.amount)}</span>
          </div>
          <div class="rsm-cut__track">
            <div class="rsm-cut__fill${r.unidentified ? ' rsm-cut__fill--unident' : ''}"
                 style="width:${fmtPct2((r.amount / maxAmount) * 100)}%;"></div>
          </div>
        </div>
      `).join('')}
      ${unidentified ? `
        <p class="rsm-cut__conclusion">
          El motor le pone rubro a ${fmtInt(conCausa)} de ${esc(fmtUnitCount(total, unit))}.
          ${esc(`${fmtInt(unidentified.units)} ${unidentified.units === 1 ? 'queda' : 'quedan'}`)} para abrir a mano en Fichas.
        </p>
      ` : ''}
    </section>
  `;
}

function buildHistoryCardHtml(history, thresholdPct) {
  const points = (history || []).filter(p => p && typeof p.pctDiff === 'number' && Number.isFinite(p.pctDiff));
  if (points.length < 2) return '';

  const max = Math.max(...points.map(p => p.pctDiff), thresholdPct, 1);
  const lastIdx = points.length - 1;
  const actual = points[lastIdx];
  const previo = points[lastIdx - 1];

  // La lectura del bloque, aritmética: de cuánto venía y en cuánto está. El
  // diagnóstico ("parece un parámetro que no se aplicó") lo define Willy sobre
  // casos reales — §7.5 de la spec.
  const subio = actual.pctDiff > previo.pctDiff;
  const lectura = Math.abs(actual.pctDiff - previo.pctDiff) < 0.05
    ? `Venía en ${fmtPct1(previo.pctDiff)} % y sigue igual.`
    : `Venía en ${fmtPct1(previo.pctDiff)} % y ${subio ? 'subió' : 'bajó'} a ${fmtPct1(actual.pctDiff)} %.`;

  return `
    <section class="rsm-card rsm-history">
      <h3 class="rsm-card__title">Cómo venía este control</h3>
      <div class="rsm-history__plot">
        <div class="rsm-history__threshold" style="bottom:${fmtPct2((thresholdPct / max) * 100)}%;">
          <span class="rsm-history__threshold-label">${fmtThreshold(thresholdPct)} %</span>
        </div>
        ${points.map((p, i) => `
          <div class="rsm-history__col">
            <span class="rsm-history__value${i === lastIdx ? ' rsm-history__value--now' : ''}">${fmtPct1(p.pctDiff)}</span>
            <div class="rsm-history__bar rsm-history__bar--${esc(p.tier || 'info')}"
                 style="height:${fmtPct2(Math.max((p.pctDiff / max) * 100, p.pctDiff > 0 ? 3 : 0))}%;"></div>
          </div>
        `).join('')}
      </div>
      <div class="rsm-history__months">
        ${points.map(p => `<span>${esc(periodToShortLabel(p.period))}</span>`).join('')}
      </div>
      <p class="rsm-history__reading">${esc(lectura)}</p>
    </section>
  `;
}

function buildTopUnitsCardHtml(topUnits, unit, controlId, nDiff) {
  if (!Array.isArray(topUnits) || topUnits.length === 0) return '';

  return `
    <section class="rsm-card rsm-top">
      <div class="rsm-card__head">
        <h3 class="rsm-card__title">Por dónde empezar</h3>
        ${controlId && nDiff > 0 ? `
          <button type="button" class="rsm-link" data-hero-detail="${esc(controlId)}" data-hero-prefilter="conDif">
            Ver todos
          </button>
        ` : ''}
      </div>
      <table class="rsm-top__table">
        <tbody>
          ${topUnits.map(u => `
            <tr${controlId && u.legajo ? ` class="rsm-top__fila" data-hero-detail="${esc(controlId)}" data-hero-tab="fichas" data-hero-search="${u.legajo}"` : ''}>
              <td class="rsm-top__legajo">${u.legajo ?? ''}</td>
              <td class="rsm-top__name">
                ${u.nombre ?? ''}
                ${u.empresa ? `<span class="rsm-top__tag">${u.empresa}</span>` : ''}
              </td>
              <td class="rsm-top__rubro">${u.rubro
                ? u.rubro
                : '<span class="rsm-top__rubro--none">sin identificar</span>'}</td>
              <td class="rsm-top__amount rsm-top__amount--${u.amount < 0 ? 'under' : 'over'}">
                ${u.amount < 0 ? '−' : ''}${formatAmount(Math.abs(u.amount))}
              </td>
              <td class="rsm-top__go">
                ${controlId && u.legajo ? `
                  <button type="button" class="rsm-link" aria-label="Abrir la ficha del legajo ${u.legajo}">›</button>
                ` : ''}
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </section>
  `;
}

/**
 * La serie de la evolución: los períodos anteriores que la pantalla ya levantó,
 * más el punto de ESTE run al final. El punto actual se calcula igual que los
 * otros —`unitsWithDiff / unitsTotal`— para que las 6 barras midan lo mismo.
 */
function buildHistorySeries(item, prev, period) {
  const total = item.summary.unitsTotal;
  // Un control sin controlar no tiene porcentaje: no dibuja una barra en cero que se lea como "cerró limpio".
  if (item.tier === 'unchecked') return [];
  if (total == null || !total) return prev;
  const pctDiff = ((item.summary.unitsWithDiff || 0) / total) * 100;
  return [...prev, { period: period || null, pctDiff, tier: item.tier }];
}
