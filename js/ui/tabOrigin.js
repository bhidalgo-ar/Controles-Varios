// tabOrigin.js — ¿El Tabulado que se subió es del mes y del cliente de la corrida?
//
// El período de la corrida arranca en el mes actual y el archivo lo elige el
// analista por el nombre: con el del mes pasado, o el de otro cliente, el control
// corre igual y queda guardado donde no va. El Tabulado que trae encabezado propio
// dice su período y su empresa: acá se comparan. Avisa y deja seguir (LEC-9); el
// que no dice nada (el de Meta4) no se avisa, porque no hay contra qué comparar.

import { getControlRuns, getControlRunFiles } from '../db.js';
import { periodMismatch, periodMismatchText, companyMatches } from '../controls/otroMes.js';

/** Cuántas corridas anteriores se miran para saber qué empresas ya trajo el cliente. */
const RUNS_BACK = 6;

/** El aviso de que el Tabulado es de otro mes, o `null`. */
export function tabPeriodNotice(tab, period) {
  const meta = tab?.parseMetadata || {};
  const other = periodMismatch({ desde: meta.period, hasta: meta.periodTo ?? meta.period }, period);
  return other ? periodMismatchText({ fileLabel: 'Tabulado', filePeriod: other.filePeriod, period }) : null;
}

/**
 * El aviso de que la empresa que dice el Tabulado no parece la del cliente, o `null`.
 * La razón social muchas veces no se parece al nombre con el que se conoce al cliente:
 * si ya vino en una corrida guardada, está confirmada y no se vuelve a avisar.
 */
export async function tabCompanyNotice(tab, client) {
  const company = tab?.parseMetadata?.empresa;
  if (!company || companyMatches(company, [client?.name, client?.code, client?.meta4Clave])) return null;

  const before = new Set();
  for (const run of (await getControlRuns(client.code)).slice(0, RUNS_BACK)) {
    const file = (await getControlRunFiles(run.id)).find(f => f.fileType === 'tab_control');
    const known = file?.parseMetadata?.empresa;
    if (!known) continue;
    if (companyMatches(company, [known])) return null;
    before.add(known);
  }
  return `Tabulado: el archivo dice ser de «${company}» y estás en ${client.name}`
    + (before.size ? `, que en las corridas anteriores traía «${[...before].join('», «')}»` : '')
    + '. Fijate que sea el archivo de este cliente.';
}

// Los que van arriba del resultado: el archivo es de otro mes o de otra empresa, los archivos son de meses distintos, uno lo
// armó la propia app, o el Tabulado trae importe en un concepto marcado como ausente (D-184).
const ARRIBA = [/: el archivo (es de .+ y estás controlando|dice ser de «)/, /^Los archivos son de meses distintos/, /: lo armó esta app/,
  /^Tabulado: trae importe en .* \(⊘\)/];

/** De los avisos de una corrida, los que ponen en duda el resultado, para mostrarlos arriba. */
export function originNoticesHtml(warnings) {
  const own = (warnings || []).filter(w => ARRIBA.some(patron => patron.test(w)));
  return own.map(text => `
    <div class="alert alert--warning" role="alert" data-tab-origin style="margin-bottom:var(--sp-4);font-weight:var(--fw-semibold);">⚠ ${esc(text)}</div>
  `).join('');
}

// La consulta a las corridas guardadas se hace una vez por archivo y cliente, no en cada dibujo.
const companyNotices = new WeakMap();

function cachedCompanyNotice(tab, client) {
  if (!companyNotices.has(tab)) {
    // Si no se pudieron leer las corridas, el aviso no sale: no es motivo para frenar la carga.
    companyNotices.set(tab, tabCompanyNotice(tab, client).catch(() => null));
  }
  return companyNotices.get(tab);
}

/** Los dos avisos del Tabulado, para dejarlos entre los de la corrida. */
export async function tabOriginNotices({ tab, period, client }) {
  if (!tab) return [];
  return [tabPeriodNotice(tab, period), await cachedCompanyNotice(tab, client)].filter(Boolean);
}

/**
 * Los avisos junto al archivo. `periodHint` dice dónde se cambia el período, que
 * depende del paso en el que esté el analista.
 */
export async function renderTabOrigin(host, { tab, period, client, periodHint = '' }) {
  if (!host) return;
  const paint = (company) => {
    const other = tab ? tabPeriodNotice(tab, period) : null;
    host.innerHTML = [other && `${other}${periodHint ? ` ${periodHint}` : ''}`, company].filter(Boolean).map(text => `
      <div class="alert alert--warning" role="alert" data-tab-origin style="margin-top:var(--sp-2);font-weight:var(--fw-semibold);">⚠ ${esc(text)}</div>
    `).join('');
  };
  if (!tab) { paint(null); return; }
  // Los dos avisos se dibujan juntos: de a uno, el segundo corría lo de abajo.
  const company = await cachedCompanyNotice(tab, client);
  if (host.isConnected) paint(company);
}

function esc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
