// carteraDelMes.js — En qué está cada cliente este mes y con qué se sigue (D-163)
//
// La pregunta del inicio es «¿con quién sigo?». Acá se contesta con lo que ya está guardado: el grupo en que cae el cliente, una
// frase con lo que pasó y UN botón. Módulo puro: no toca la base ni la pantalla.

import { CONTROL_REGISTRY } from './registry.js';
import { controlAppliesToClient } from './scope.js';

export const GRUPOS = [['todos', 'Todos'], ['empezar', 'Para empezar'], ['revision', 'En revisión'], ['cerrado', 'Cerrados']];

const controles = (n, que) => `${n} ${n === 1 ? 'control' : 'controles'}${que ? ` ${que}` : ''}`;
const PESO = ['error', 'warn', 'unchecked', 'ok'];

/** El color del mes: el del peor control. `neutral` si hay corridas y ninguna controla (sólo reportes). */
export function tierDelMes(tiers) {
  return PESO.find(t => tiers.includes(t)) || 'neutral';
}

/**
 * @param {{tier:string, run:{isDefinitive?:boolean}, summary:object}[]} resultados  el que vale de cada control del mes
 * @param {boolean} hayCorrida  hubo alguna corrida en el mes, aunque no haya dejado resultados
 * @returns {{ grupo:'empezar'|'revision'|'cerrado', tier:string, texto:string }}
 */
export function estadoDelMes(resultados, hayCorrida) {
  if (!resultados.length) return { grupo: 'empezar', tier: 'neutral', texto: hayCorrida ? 'Corrida sin resultados' : 'Sin correr este mes' };
  const tier = tierDelMes(resultados.map(r => r.tier));
  const con = (t, f = () => true) => resultados.filter(r => r.tier === t && f(r)).length;
  // Un amarillo sin diferencias es uno que no comparó nada (D-107): no está «dentro del umbral».
  const comparo = (r) => (r.summary?.unitsWithDiff || 0) > 0;
  // Y el que nunca llega al rojo (Vencimientos) puede estar muy por encima del umbral.
  const avisa = (r) => r.summary?.semaforoCeiling === 'warn';
  const rojos = con('error'), dentro = con('warn', r => comparo(r) && !avisa(r)), avisos = con('warn', r => comparo(r) && avisa(r)), sinComparar = con('warn', r => !comparo(r)), sin = con('unchecked');
  const que = [rojos && controles(rojos, 'con diferencias'), dentro && controles(dentro, 'dentro del umbral'), avisos && controles(avisos, 'con avisos'),
    sinComparar && controles(sinComparar, 'sin comparar'), sin && controles(sin, 'sin controlar')].filter(Boolean)
    // La palabra «controles» va una sola vez.
    .map((t, i) => (i ? t.replace(/ control(es)?/, '') : t)).join(', ');
  const cerrado = resultados.every(r => r.run.isDefinitive);
  if (cerrado) return { grupo: 'cerrado', tier, texto: `Revisado, ${que || controles(resultados.length)}` };
  return { grupo: 'revision', tier, texto: que || (tier === 'ok' ? 'Sin diferencias, falta marcarlo como revisado' : 'Reportes generados, falta marcarlos como revisados') };
}

/**
 * Con qué se arranca un mes sin correr: como la última vez. Un cliente que todavía no corrió nada va al Paquete Meta4 si
 * todos sus controles salen de ahí, y si no, a elegir controles.
 * @returns {'paquete'|'controles'}
 */
export function porDondeEmpieza(client, corridas, configPorControl = new Map()) {
  const ultima = corridas.find(r => r.selectedControls?.some(id => CONTROL_REGISTRY[id]));
  if (ultima) return ultima.selectedControls.some(id => CONTROL_REGISTRY[id]?.paquete) ? 'paquete' : 'controles';
  if (client.sourceSystem !== 'meta4') return 'controles';
  const suyos = Object.values(CONTROL_REGISTRY).filter(c => controlAppliesToClient(c, client, configPorControl.get(c.id)));
  return suyos.some(c => !c.paquete) ? 'controles' : 'paquete';
}
