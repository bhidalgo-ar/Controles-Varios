// runCompleteness.js — Qué le falta a una corrida, y cuál es el resultado que vale de cada control en un mes.
//
// Un mes se controla casi siempre en varias corridas: los archivos llegan de a poco. Mirar una sola dejaba en
// verde un mes con otro control en rojo. El inicio, el checklist y la evolución de resultados preguntan acá, así
// no pueden volver a contestar distinto.

import { safeSummarize } from './safeSummarize.js';
import { semaforoTierOf } from './semaforo.js';

/**
 * Los controles que se eligieron para la corrida y no tienen resultado guardado.
 * Una corrida muy vieja puede no traer `selectedControls`: ahí no se sabe, y no se inventa que falta algo.
 *
 * @param {{selectedControls?: string[]}} run
 * @param {{controlId: string}[]} resultRows
 * @param {Record<string, object>} [registry]  si viene, no se piden los controles que la app ya no tiene: nadie
 *   podría volver a correrlos
 * @returns {string[]} ids, en el orden en que se eligieron
 */
export function missingControls(run, resultRows, registry) {
  const saved = new Set((resultRows || []).map(r => r.controlId));
  return [...new Set(run?.selectedControls || [])].filter(id => !saved.has(id) && (!registry || registry[id]));
}

/**
 * Las filas guardadas más una por cada control que falta, con la misma forma que un control que se cortó: así cada
 * pantalla lo muestra «Sin controlar» sin tratarlo aparte.
 */
export function withMissingControls(run, resultRows) {
  return [
    ...(resultRows || []),
    ...missingControls(run, resultRows).map(controlId => ({
      controlId,
      results: { roto: true, error: 'Se eligió para esta corrida, pero su resultado no quedó guardado' },
    })),
  ];
}

/**
 * El resultado que vale de cada control entre varias corridas (las de un mes).
 *
 *   · Vale el más reciente, sea borrador o definitivo: un rojo nuevo en borrador no queda tapado por el verde que
 *     se había marcado antes. Quien quiera sólo definitivos pasa sólo esas corridas (el checklist).
 *   · Al revés no: un borrador que da mejor no tapa lo que alguien marcó como definitivo con diferencias. El mes
 *     mejora recién cuando se marca la corrida nueva.
 *   · Una corrida sin ningún resultado (cancelada, o que no se pudo guardar) no cuenta.
 *   · Un «Sin controlar» más nuevo no tapa el rojo anterior: no controló nada, así que no lo desmiente. A un verde
 *     o un amarillo sí lo reemplaza, porque lo último que se intentó no cerró.
 *   · Una corrida que dice qué empresas cubrió (paquete Meta4) sólo reemplaza a otra de las mismas empresas. Si el
 *     mes se controla empresa por empresa, de cada control vale el peor: el verde de una no tapa el rojo de la otra.
 *     Una corrida que no lo dice (el asistente, o una vieja) vale para todas, como siempre.
 *
 * @param {{run: object, rows: object[]}[]} runs  las corridas con sus resultados, en cualquier orden
 * @param {object} opts
 * @param {Record<string, object>} opts.registry  CONTROL_REGISTRY
 * @param {number} [opts.thresholdPct]
 * @param {boolean} [opts.preferDefinitive]  la evolución mes a mes compara contra lo que alguien firmó: de cada
 *   control gana el definitivo, y el borrador sólo si no hay otro
 * @returns {Map<string, {run: object, row: object, ctrl: object, summary: object, tier: string}>}
 */
export function latestResultByControl(runs, { registry, thresholdPct, preferDefinitive = false }) {
  const ordered = runs
    .filter(({ rows }) => rows?.length > 0)
    .sort((a, b) => (preferDefinitive ? Number(!!b.run.isDefinitive) - Number(!!a.run.isDefinitive) : 0)
      || String(b.run.createdAt || '').localeCompare(String(a.run.createdAt || ''))
      || (b.run.id || 0) - (a.run.id || 0));

  // Cada resultado se resume una sola vez, aunque se mire en varias empresas.
  const evaluated = ordered.map(({ run, rows }) => ({
    run,
    results: withMissingControls(run, rows).filter(row => registry[row.controlId]).map(row => {
      const ctrl = registry[row.controlId];
      const summary = safeSummarize(ctrl, row.results);
      return { run, row, ctrl, summary, tier: semaforoTierOf(summary, thresholdPct) };
    }),
  }));
  const companiesOf = (run) => (Array.isArray(run.empresas) ? run.empresas : []);
  const companies = [...new Set(evaluated.flatMap(({ run }) => companiesOf(run)))];
  if (companies.length <= 1) return latestOf(evaluated);

  const perCompany = companies.map(c => latestOf(evaluated.filter(({ run }) => !companiesOf(run).length || companiesOf(run).includes(c))));
  const out = new Map();
  for (const { results } of evaluated) {        // en el orden de siempre: primero lo de la corrida más nueva
    for (const { row: { controlId } } of results) {
      if (out.has(controlId)) continue;
      out.set(controlId, perCompany.map(m => m.get(controlId)).filter(Boolean).reduce(worstOf));
    }
  }
  return out;
}

/** Del que más pide atención al que menos (el mismo orden que usa el inicio para elegir qué corrida abrir). */
const TIER_WEIGHT = { error: 0, warn: 1, unchecked: 2, ok: 3, info: 4 };

/** El peor de dos resultados del mismo control; a igual color, el de la corrida más nueva. */
function worstOf(a, b) {
  const diff = TIER_WEIGHT[b.tier] - TIER_WEIGHT[a.tier];
  return diff < 0 || (diff === 0 && String(b.run.createdAt || '') > String(a.run.createdAt || '')) ? b : a;
}

/** El resultado que vale de cada control entre corridas que se reemplazan unas a otras, ya ordenadas. */
function latestOf(evaluated) {
  const out = new Map();
  const settled = new Set();   // los que ya tienen un resultado que sí controló
  const signed = new Set();    // los que ya se miraron en su último definitivo
  for (const { run, results } of evaluated) {
    for (const result of results) {
      const { row, tier } = result;
      const lookForSigned = !!run.isDefinitive && !signed.has(row.controlId);
      if (settled.has(row.controlId) && !lookForSigned) continue;
      if (run.isDefinitive) signed.add(row.controlId);
      if (settled.has(row.controlId)) {
        const latest = out.get(row.controlId).tier;
        const signedIsWorse = (tier === 'error' && latest !== 'error') || (tier === 'warn' && latest === 'ok');
        if (signedIsWorse) out.set(row.controlId, result);
        continue;
      }
      if (!out.has(row.controlId) || tier === 'error') out.set(row.controlId, result);
      if (tier !== 'unchecked') settled.add(row.controlId);
    }
  }
  return out;
}
