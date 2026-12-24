// compararCorridas.js — Qué se arregló, qué sigue y qué apareció entre dos corridas del mismo control.
//
// Compara a QUIÉNES marcó cada corrida, con las claves que publica el `summarize` (`resumen.unitKeys`). No recalcula
// nada ni decide quién tiene diferencia.
//
// «Corregido» es una afirmación fuerte: que un legajo ya no se marque no alcanza. Pudo no venir en el archivo, venir sin
// el dato, o quedar afuera de la comparación. Sólo se dice corregido si el control está en `DIFERENCIAS` y la cuenta que
// antes daba diferencia hoy se hizo y cierra; el resto se informa como «ya no se marca», sin decir por qué.

import { makeLegajoKey } from '../utils/legajo.js';
import { PARAM_DEFS } from './meta4Parametros.js';
import { NR_CONCEPTS } from './nr.js';
import { isDiff, toleranceOfResults } from './tolerance.js';

/**
 * Los controles que guardan a TODOS los que miraron, con la cuenta de cada uno: `filas` (la nómina), `key` (la misma
 * clave que publican en `unitKeys`) y `difs` (cada diferencia; `null` = no se pudo comparar).
 */
const DIFERENCIAS = {
  brutos:        { filas: r => r.rows, difs: f => [f.ctrlSalBase, f.ctrlACuFutAumen] },
  gs_pers:       { filas: r => r.rows, difs: f => [f.ctrlGtos, f.ctrlDto] },
  nr:            { filas: r => r.rows, difs: f => NR_CONCEPTS.map(c => f.valores[c.key]?.ctrl) },
  rend_x_ee:     { filas: r => r.rows, difs: f => [f.dif] },
  control_netos: { filas: r => r.rows, difs: f => [f.residuo], porEmpresa: r => (r.empresas || []).length > 1 },
  gtn_gsma:      { filas: r => r.empleados, difs: f => [f.diferencia], key: f => f.clave },
  // Las filas del paquete ya traen la clave del cliente.
  m4p_netos:     { filas: r => r.filas, difs: f => [f.baja ? null : f.varPct], marcada: f => f.alerta, key: f => f.legajo },
};

/** Mapa clave → filas de la nómina que miró el control; `null` si no está en `DIFERENCIAS`. */
function nominaDe({ controlId, results }) {
  const def = DIFERENCIAS[controlId];
  const filas = def?.filas(results);
  if (!Array.isArray(filas)) return null;
  const legajoKey = makeLegajoKey(results.legajoKeyMode);
  const porEmpresa = def.porEmpresa?.(results);
  const out = new Map();
  for (const f of filas) {
    const k = def.key ? def.key(f) : porEmpresa ? `${f.empresa}|${legajoKey(f.legajo)}` : legajoKey(f.legajo);
    if (k) out.set(String(k), [...(out.get(String(k)) || []), f]);
  }
  return out;
}

const num = (v) => typeof v === 'number' && Number.isFinite(v);

/** ¿Todo lo que antes daba diferencia hoy se pudo comparar? (que hoy cierre ya lo dice el control, que no lo marca). */
function verificado(controlId, filasHoy, filasAntes, tolAntes) {
  if (!filasHoy?.length || !filasAntes?.length) return false;
  const { difs, marcada } = DIFERENCIAS[controlId];
  if (marcada) return filasHoy.every(f => difs(f).every(num));
  const hoy = filasHoy.map(difs);
  // Antes estaba en un solo archivo (D-140): no tenía ninguna cuenta. Corregido es que hoy tenga al menos una.
  if (!filasAntes.some(f => difs(f).some(num))) return hoy.every(h => h.some(num));
  return filasAntes.map(difs).every(fila => fila.every((v, i) => !num(v) || !isDiff(v, tolAntes) || hoy.every(h => num(h[i]))));
}

/** Las claves de los marcados; `null` si el control no las informa, o informa menos de los que contó. */
function clavesDe(summary) {
  if ((summary.unitsWithDiff || 0) === 0) return [];
  const claves = summary.resumen?.unitKeys;
  return Array.isArray(claves) && claves.length >= summary.unitsWithDiff ? claves : null;
}

const comparable = ({ results, summary }) => !!results && !results.error && !!summary && summary.status !== 'error'
  && !summary.sinControlar && !!summary.unit && clavesDe(summary) !== null;

/** Lo que hace que dos corridas del mismo mes sean de nóminas distintas, o que lean distinto el legajo. */
const corteDe = (r) => JSON.stringify([r.quincena ?? null, r.quincenaActual ?? null, r.empresa ?? null, r.legajoKeyMode ?? null,
  (r.empresas || []).map(String).sort()]);

/** El legajo sin ceros adelante: sólo para darse cuenta de que las dos corridas lo escriben distinto. */
const sinCeros = (key) => String(key).replace(/(^|\|)0+(?=[^|])/, '$1').toUpperCase();

/** Miden con su propio margen y no con el monto del cliente, aunque la corrida lo lleve estampado (D-069). */
const conMargenPropio = (controlId) => controlId === 'control_netos' || controlId.startsWith('m4p_');

/**
 * @param {{ controlId:string, results:object, summary:object }} actual
 * @param {{ controlId:string, results:object, summary:object }} previa
 * @returns {null | { corregidos:object[], salieron:object[], siguen:object[], nuevos:object[], avisos:string[], nomina:string[]|null }}
 *   cada uno `{ key, label }`. `salieron`: ya no se marcan, pero no se pudo comprobar que estén bien. `nomina`: todos los
 *   que miró el control en esta corrida, si los guarda. `null` si no son comparables.
 */
export function compararControl(actual, previa) {
  if (!comparable(actual) || !comparable(previa) || actual.summary.unit !== previa.summary.unit) return null;
  if (corteDe(actual.results) !== corteDe(previa.results)) return null;
  const hoy = clavesDe(actual.summary), antes = clavesDe(previa.summary);
  const enHoy = new Set(hoy.map(c => c.key)), enAntes = new Set(antes.map(c => c.key));
  const de = (c) => ({ key: String(c.key), label: c.label || '' });
  const nuevos = hoy.filter(c => !enAntes.has(c.key)).map(de), fuera = antes.filter(c => !enHoy.has(c.key)).map(de);
  // El mismo empleado con dos claves saldría como corregido y como nuevo a la vez.
  const escritos = new Set(fuera.map(c => sinCeros(c.key)));
  if (nuevos.some(c => escritos.has(sinCeros(c.key)))) return null;

  const nominaHoy = nominaDe(actual), nominaAntes = nominaDe(previa);
  if (nominaHoy?.size && nominaAntes?.size) {
    // Dos liquidaciones con otra gente (otra empresa, otro grupo) no son una corrección de la otra.
    const comunes = [...nominaHoy.keys()].filter(k => nominaAntes.has(k)).length;
    if (comunes < Math.min(nominaHoy.size, nominaAntes.size) / 2) return null;
  }
  const tolAntes = toleranceOfResults(previa.results), tolHoy = toleranceOfResults(actual.results);
  const bien = (c) => !!nominaHoy && !!nominaAntes
    && verificado(actual.controlId, nominaHoy.get(c.key), nominaAntes.get(c.key), tolAntes);

  const avisos = [];
  if (tolHoy !== tolAntes && !conMargenPropio(actual.controlId)) avisos.push(`Cambió el monto desde el que se marca: antes ${plata(tolAntes)}, ahora ${plata(tolHoy)}. Parte del cambio puede ser por eso.`);
  avisos.push(...avisosDeParametros(actual.results, previa.results));
  return {
    corregidos: fuera.filter(bien),
    salieron: fuera.filter(c => !bien(c)),
    siguen: hoy.filter(c => enAntes.has(c.key)).map(de),
    nuevos,
    avisos,
    nomina: nominaHoy ? [...nominaHoy.keys()] : null,
  };
}

const plata = (v) => `$ ${v.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * Lo que cambió en cómo mide el control. El Paquete Meta4 anota un parámetro recién cuando algún legajo lo usa: uno que
 * figura en una sola corrida pudo cargarse en el medio o no, y se dice así.
 */
function avisosDeParametros(hoy, antes) {
  const json = (v) => JSON.stringify(v ?? null);
  const umbral = (r) => (num(r.umbralPct) ? r.umbralPct : null);   // en el paquete es un texto con los umbrales usados
  const valores = (r) => new Map((Array.isArray(r.parametrosCliente) ? r.parametrosCliente : [])
    .map(p => [`${p.nombre}|${p.origen ?? ''}`, json(p.valor)]));
  const a = valores(hoy), b = valores(antes);
  const cambio = umbral(hoy) !== umbral(antes)
    || ['thresholds', 'topeUsado', 'tolerancia'].some(k => json(hoy[k]) !== json(antes[k]))
    || json(hoy.meta?.conceptConfig) !== json(antes.meta?.conceptConfig)
    || [...a].some(([k, v]) => b.has(k) && b.get(k) !== v);
  if (cambio) return ['Cambió la configuración del control entre las dos corridas. Parte del cambio puede ser por eso.'];
  const deUnaSola = [...new Set([...a.keys()].filter(k => !b.has(k)).concat([...b.keys()].filter(k => !a.has(k)))
    .map(k => PARAM_DEFS[k.split('|')[0]]?.label || k.split('|')[0]))];
  return deUnaSola.length
    ? [`En una sola de las dos corridas se usó un parámetro propio del cliente: ${deUnaSola.join(', ')}. Si lo cargaste en el medio, parte del cambio puede ser por eso.`]
    : [];
}

const LISTAS = ['nuevos', 'siguen', 'salieron', 'corregidos'];

/** ¿El control cruza algo? Los que sólo arman un reporte no tienen unidad y no fallaron. */
const cruza = (c) => !!c.summary?.unit || !!c.summary?.sinControlar || c.summary?.status === 'error' || !!c.results?.error;
const marcados = (c) => (c?.summary?.resumen?.unitKeys || []).map(u => String(u.key));

/**
 * Junta la comparación de todos los controles en una sola por legajo (o por la unidad principal de la corrida).
 *
 * Con varios controles, un legajo cae en UN lugar: `nuevos` si algún control lo marca y antes no lo marcaba, aunque ya
 * saliera en otro (es lo que se pudo romper al corregir); `corregidos` sólo si no quedó marcado en ninguno ni estaba
 * marcado en uno que hoy no se pudo comparar.
 *
 * @param {{controlId:string, label:string, results:object, summary:object}[]} actuales
 * @param {{controlId:string, label:string, results:object, summary:object}[]} previos
 * @param {string|null} unit  la unidad principal: un legajo y una cuenta no se suman
 * @returns {null | { controles:object[], sinComparar:string[], huboCambio:boolean, marcadosAntes:Set<string>,
 *   corregidos:object[], salieron:object[], siguen:object[], nuevos:object[], nomina:string[]|null }}
 *   `sinComparar`: los que quedaron afuera y pueden tener algo para mirar.
 */
export function compararCorridas(actuales, previos, unit) {
  if (!unit) return null;
  const antes = new Map(previos.map(p => [p.controlId, p]));
  const controles = [], sinComparar = [];
  const hoyEnOtro = new Set(), antesEnOtro = new Set(), marcadosAntes = new Set();
  for (const c of actuales) {
    const previo = antes.get(c.controlId);
    antes.delete(c.controlId);
    const mismaUnidad = c.summary?.unit === unit;
    if (previo?.summary?.unit === unit) marcados(previo).forEach(k => marcadosAntes.add(k));
    const cambio = mismaUnidad && previo ? compararControl(c, previo) : null;
    if (cambio) { controles.push({ controlId: c.controlId, label: c.label, ...cambio }); continue; }
    if (mismaUnidad) marcados(c).forEach(k => hoyEnOtro.add(k));
    if (previo?.summary?.unit === unit) marcados(previo).forEach(k => antesEnOtro.add(k));
    // Uno de otra unidad que hoy cerró no deja nada pendiente: no hace falta nombrarlo.
    const cerro = c.summary?.unit && !mismaUnidad && !c.summary.unitsWithDiff && !c.summary.sinControlar && !c.results?.error;
    if (cruza(c) && !cerro) sinComparar.push(c.label);
  }
  if (!controles.length) return null;
  // Los que antes marcaban a alguien y hoy no se corrieron.
  for (const p of antes.values()) {
    if (!p.summary?.unitsWithDiff) continue;
    if (p.summary.unit === unit) marcados(p).forEach(k => { antesEnOtro.add(k); marcadosAntes.add(k); });
    sinComparar.push(p.label);
  }

  const estados = new Map();   // key → { key, label, en: Set de listas }
  for (const c of controles) {
    for (const lista of LISTAS) {
      for (const u of c[lista]) {
        const e = estados.get(u.key) || { key: u.key, label: '', en: new Set() };
        e.en.add(lista);
        e.label ||= u.label;
        estados.set(u.key, e);
      }
    }
  }
  const out = { corregidos: [], salieron: [], siguen: [], nuevos: [] };
  for (const { key, label, en } of [...estados.values()].sort((a, b) => porClave(a.key, b.key))) {
    let lista = LISTAS.find(l => en.has(l));
    if ((lista === 'corregidos' || lista === 'salieron') && hoyEnOtro.has(key)) lista = 'siguen';
    if (lista === 'corregidos' && antesEnOtro.has(key)) lista = 'salieron';
    out[lista].push({ key, label });
  }
  // El mapa sólo se dibuja si se sabe quiénes son todos: los que ya no vinieron se suman, porque antes estaban.
  const todos = new Set(controles.flatMap(c => c.nomina || []));
  if (todos.size) [...estados.keys()].forEach(k => todos.add(k));
  return {
    controles, sinComparar, ...out, marcadosAntes,
    huboCambio: controles.some(c => c.corregidos.length || c.salieron.length || c.nuevos.length),
    nomina: todos.size ? [...todos].sort(porClave) : null,
  };
}

const porClave = (a, b) => a.localeCompare(b, 'es', { numeric: true });

/** La empresa a la que se cortó una corrida del Paquete Meta4 (la escribe meta4PaqueteView.js en las notas); '' si no hubo corte. */
export const corteDeCorrida = (run) => /^Paquete Meta4.* · empresa (.+)$/.exec(run?.notes || '')?.[1] ?? '';

/** Las corridas con las que se puede comparar `run`: mismo período y corte, anteriores, de la más nueva a la más vieja. */
export function corridasAnteriores(run, todas) {
  return todas
    .filter(r => r.id !== run.id && r.period === run.period && (r.createdAt || '') < (run.createdAt || '') && corteDeCorrida(r) === corteDeCorrida(run))
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}
