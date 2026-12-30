// etapas.js — En qué etapa del mes y en qué tema va cada control en el Detalle (D-219) y en «Controles» (D-228)
//
// Con veinte controles en una lista no se sabe por dónde empezar. Van separados como trabaja el equipo: pre nómina, nómina
// y post nómina. La etapa es el TEMA, no cuándo se puede correr: «Novedades cargadas contra liquidadas» es de pre nómina
// aunque necesite el mes liquidado. `tests/etapas.test.js` frena si un control nuevo no está en ningún tema.

export const ETAPAS = [
  { id: 'pre', nombre: 'Pre nómina', temas: [
    ['Novedades', ['m4p_planilla_novedades', 'm4p_planilla_ausencias', 'm4p_novedades', 'm4p_ausentismo', 'novedades_importador', 'novedades_liquidacion']],
    ['Dotación y vencimientos', ['m4p_dotacion', 'm4p_vencimientos', 'cat_x_empleados']],
  ] },
  { id: 'nomina', nombre: 'Nómina', temas: [
    ['Aportes y contribuciones', ['m4p_aportes', 'm4p_contribuciones', 'planilla_perfumistas']],
    ['Ganancias', ['m4p_ganancias', 'm4p_ganancias_impuesto', 'm4p_ganancias_variaciones', 'm4p_siradig', 'm4p_cargas_familia', 'acumuladores_ganancias']],
    ['SAC', ['m4p_sac', 'm4p_aportes_sac']],
    ['Netos', ['m4p_netos', 'm4p_netos_imposibles', 'm4p_sobregiros', 'm4p_negativos', 'control_netos']],
    ['Sueldo y conceptos', ['m4p_concepto_falta', 'm4p_vacaciones', 'm4p_aumento_sin_retro', 'm4p_forzados', 'm4p_parametros_vigencia', 'saldo_vacaciones',
      'brutos', 'brutos_reporte', 'gs_pers', 'gs_pers_reporte', 'nr', 'nr_reporte', 'variaciones_sueldos', 'variaciones_conceptos', 'pop_variaciones', 'agrupadores']],
  ] },
  { id: 'post', nombre: 'Post nómina', temas: [
    ['Acreditación y datos bancarios', ['m4p_acreditacion', 'm4p_bancarios', 'acreditaciones_reporte']],
    ['Contable', ['m4p_desglosada', 'rend_vs_asiento', 'rend_vs_tabu', 'rend_x_ee', 'neteo_asiento_marval', 'conta_desglosada', 'finadiet_asiento', 'piano_asiento', 'gtn_gsma', 'reporte_oxbow']],
  ] },
];

/** Uno que nadie ubicó no desaparece: queda en nómina, en «Otros». */
export function etapaDe(controlId) {
  for (const e of ETAPAS) if (e.temas.some(([, ids]) => ids.includes(controlId))) return e.id;
  return 'nomina';
}

/** Todos los temas, en el orden de la nómina. */
export const TEMAS = [...ETAPAS.flatMap(e => e.temas.map(([tema]) => tema)), 'Otros'];

/** El tema de un control («Ganancias», «Netos»), o «Otros». */
export const temaDe = (controlId) => ETAPAS.flatMap(e => e.temas).find(([, ids]) => ids.includes(controlId))?.[0] || 'Otros';

/** Con qué otra palabra se busca un tema: ningún control dice «IG» en su nombre. */
const TAMBIEN = { Ganancias: 'IG F572 F.572 formulario 572' };
const llano = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** ¿Lo escrito encuentra a este control? Cada palabra tiene que empezar una de su nombre o de su tema. */
export function coincideControl(texto, { id, label }) {
  const tema = temaDe(id), palabras = llano(`${label} ${tema} ${TAMBIEN[tema] || ''}`).split(/[\s:,()«»]+/);
  return llano(texto).split(/\s+/).filter(Boolean).every(q => palabras.some(p => p.startsWith(q)));
}

/**
 * Los mismos controles, por momento de la nómina: pre nómina, nómina y post nómina. Dentro de cada etapa queda el orden que
 * traen (los que piden algo, primero).
 * @template T
 * @param {T[]} items
 * @param {(item: T) => string} idDe
 * @returns {T[]}
 */
export function ordenadosPorEtapa(items, idDe) {
  return ETAPAS.flatMap(({ id }) => items.filter(x => etapaDe(idDe(x)) === id));
}

/**
 * Los controles de una corrida repartidos en las tres etapas. Las tres salen siempre, aunque de una no se haya corrido nada.
 * El orden adentro de cada tema es el que traen (los que piden algo, primero).
 * @template T
 * @param {T[]} items
 * @param {(item: T) => string} idDe
 * @returns {{ id: string, nombre: string, items: T[], temas: [string, T[]][] }[]}
 */
export function enEtapas(items, idDe) {
  return ETAPAS.map(({ id, nombre, temas }) => {
    const suyos = items.filter(x => etapaDe(idDe(x)) === id);
    const deAlguno = new Set(temas.flatMap(([, ids]) => ids));
    return { id, nombre, items: suyos,
      temas: [...temas.map(([tema, ids]) => [tema, suyos.filter(x => ids.includes(idDe(x)))]),
        ['Otros', suyos.filter(x => !deAlguno.has(idDe(x)))]].filter(([, xs]) => xs.length) };
  });
}
