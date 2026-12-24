// elegirControles.js — En qué grupo va cada control del Paso 1 y cuáles vienen marcados (D-164)
//
// Los controles de un cliente se leen mejor juntos por lo que miran que en el orden en que se programaron. El grupo no sale
// del registry porque no cambia nada de cómo corre un control: es sólo dónde se lo busca. `tests/elegirControles.test.js`
// frena si un control nuevo no está en ningún grupo.

export const GRUPOS_DE_CONTROLES = [
  ['Sueldos y conceptos', ['brutos', 'brutos_reporte', 'gs_pers', 'gs_pers_reporte', 'nr', 'nr_reporte', 'control_netos', 'cat_x_empleados', 'agrupadores']],
  ['Entre meses y quincenas', ['variaciones_sueldos', 'variaciones_conceptos', 'pop_variaciones']],
  ['Costos y contabilidad', ['rend_vs_tabu', 'rend_vs_asiento', 'rend_x_ee', 'neteo_asiento_marval', 'conta_desglosada', 'finadiet_asiento', 'piano_asiento', 'gtn_gsma', 'reporte_oxbow']],
  ['Novedades y pagos', ['novedades_importador', 'novedades_liquidacion', 'acreditaciones_reporte']],
  ['Vacaciones, Ganancias y sindicatos', ['saldo_vacaciones', 'acumuladores_ganancias', 'planilla_perfumistas']],
];
const OTROS = 'Otros';

export function grupoDelControl(controlId) {
  return GRUPOS_DE_CONTROLES.find(([, ids]) => ids.includes(controlId))?.[0] || OTROS;
}

/** Los controles repartidos en sus grupos, en el orden de arriba y sin grupos vacíos. */
export function enGrupos(unidades, idDe) {
  return [...GRUPOS_DE_CONTROLES.map(([nombre, ids]) => [nombre, ids.flatMap(id => unidades.filter(u => idDe(u) === id))]),
    [OTROS, unidades.filter(u => grupoDelControl(idDe(u)) === OTROS)],
  ].filter(([, lista]) => lista.length);
}

/**
 * Lo que se corrió la última vez antes de este mes: todos los controles elegidos en ese período, en una o en varias corridas.
 * @param {{period:string, selectedControls:string[]}[]} corridas  del cliente, en cualquier orden
 * @param {string} period  el mes que se va a controlar ('2026-12')
 * @param {string[]} disponibles  los que hoy se le ofrecen al cliente
 * @returns {{ period:string, ids:string[] } | null}
 */
export function losDeLaUltimaVez(corridas, period, disponibles) {
  const deAntes = corridas.filter(r => r.period < period && r.selectedControls?.some(id => disponibles.includes(id)));
  if (!deAntes.length) return null;
  const ultimo = deAntes.map(r => r.period).sort().at(-1);
  const elegidos = new Set(deAntes.filter(r => r.period === ultimo).flatMap(r => r.selectedControls));
  return { period: ultimo, ids: disponibles.filter(id => elegidos.has(id)) };
}
