// tablasLeidas.js — Qué tablas del paquete de Meta4 lee cada control mientras corre, contra las que declara en
// NECESIDADES. La que no declara, si llega cortada o no viene, la usa igual y nadie avisa.
// Los tests del paquete arman el paquete con `vigilar` y corren cada control adentro de `sinDeclarar`: así se mira
// en todos los casos que ya arman y no depende de que alguien se acuerde.

const { NECESIDADES } = await import('../../js/controls/meta4Paquete.js');
const { PAQUETE_TABLAS } = await import('../../js/parsers/meta4PaqueteParser.js');
const { motivosCortadas } = await import('../../js/controls/meta4PaqueteFiscal.js');

/** De qué tablas sale cada cosa del paquete armado. Lo que no está acá ni en SIN_TABLA hace fallar el test. */
const CATALOGO = ['conceptos'];
const DE_TABLA = {
  fases: ['fases_alta'], tpEmpl: ['hist_tp_empl'], histEmp: ['hist_empresas'], empresaEl: ['hist_empresas'],
  histEmpBase: ['hist_empresas_base'], empresaEnBase: ['hist_empresas_base'],
  netosBase: ['netos_base'], netosBaseIlegibles: ['netos_base'], netosBaseFuera: ['netos_base'],
  sobregirosHistoria: ['sobregiros_historia'], sobregirosIlegibles: ['sobregiros_historia'],
  hayFormulas: ['formulas_vigentes'], textoFormula: ['formulas_vigentes'], referencias: ['formulas_vigentes'], valorSociedad: ['val_sociedad'],
  col: CATALOGO, colsAncla: CATALOGO, idsPartes: CATALOGO, notaPartes: CATALOGO, colConcepto: CATALOGO, faltaAncla: CATALOGO, faltaConcepto: CATALOGO,
  conceptosDeColumna: CATALOGO, conceptos: CATALOGO, nombreConcepto: CATALOGO,
  totalesPorNombre: ['totales'], nombreTotal: ['totales'],
  colsQueSumanA: ['normas', 'conceptos'], colsDeTotales: ['normas', 'conceptos'], colsTotalesYAcumulados: ['normas', 'conceptos'],
  nombresPorColumna: ['normas', 'conceptos', 'totales'],
};
/**
 * Lo que sale del acumulado, de los parámetros o de `rl_columnas`, que declaran todos. La empresa de cada legajo
 * para el corte y los parámetros la cubre `usaEmpresas` (`motivosCortadas`).
 */
const SIN_TABLA = new Set(['tablas', 'keyFn', 'empresasDeLaBase', 'empresasSel', 'ilegibles', 'fueraDeEmpresa', 'colsRlDerivadas', 'mesesConPagos',
  'sociedad', 'baseEntera', 'empresaExtraccion', 'hayFuera', 'usaEmpresas', 'legajosEnVariasSociedades', 'parametros', 'empresaDe', 'paramsDe', 'param',
  'usarParam', 'parametrosPorNivel', 'idsOtros', 'idsAncla', 'liquidados', 'entradas', 'entradasRc', 'legajosRc', 'conceptosRc', 'entradasFuera',
  'legajosFuera', 'todasLasEntradas', 'suma', 'mesesDeLegajo', 'fechaPago', 'tieneMes', 'cobroEnMes', 'colsRl']);

let leidas = new Set();
let ultimo = null;
let corridas = 0;
export const corridasVigiladas = () => corridas;

/** El mismo paquete, anotando qué se lee. */
export function vigilar(paquete) {
  const nuevas = Object.keys(paquete).filter(k => !DE_TABLA[k] && !SIN_TABLA.has(k));
  if (nuevas.length) throw new Error(`tablasLeidas.js no sabe de qué tabla sale: ${nuevas.join(', ')}`);
  const tablas = new Proxy(paquete.tablas, { get: (t, k) => { if (typeof k === 'string') leidas.add(k); return t[k]; } });
  return new Proxy(paquete, { get: (p, k) => {
    ultimo = p;
    for (const t of DE_TABLA[k] || []) leidas.add(t);
    return k === 'tablas' ? tablas : p[k];
  } });
}

/** Corre un control y deja en `res` lo que devolvió y en `tablas` las que leyó sin declarar. */
export function sinDeclarar(correr) {
  leidas = new Set(); ultimo = null;
  const res = correr();
  const nec = NECESIDADES[res?.controlId];
  if (!nec) return { res, tablas: [] };
  corridas++;
  // La pregunta se le hace a la app: con esa tabla cortada, ¿el control se frena? (Una que el lector no conoce no entra nunca.)
  return { res, tablas: [...leidas].filter(t => PAQUETE_TABLAS[t] && !motivosCortadas(nec, { cortadas: { [t]: 'cortada' } }, ultimo).length).sort() };
}
