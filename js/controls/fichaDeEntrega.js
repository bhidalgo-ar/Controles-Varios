// fichaDeEntrega.js — Lo que conviene mirar antes de mandar el archivo que arma un control (D-161).
//
// La mitad de estos controles no tiene diferencias que mostrar: su resultado es un archivo. La ficha junta en un lugar los
// avisos que el control ya calcula y suma lo que se puede leer del resultado: cuántas filas van, los totales de control y
// las columnas que salen vacías. No decide que el archivo está bien: dice qué revisó la app y qué quedó para mirar.

import { EXPORT_CONTRACTS, NECESSITY } from '../exports/contracts.js';
import { formatAmount } from '../utils/currency.js';
import { reporteRowHasValue } from './nr.js';

const plural = (n, uno, muchos) => `${n.toLocaleString('es-AR')} ${n === 1 ? uno : muchos}`;
const bien = (que, valor = '') => ({ tono: 'ok', que, valor });
const mirar = (que, valor = '') => ({ tono: 'warn', que, valor });
const dato = (que, valor = '') => ({ tono: 'info', que, valor });

/** Vacía es lo normal: casi nadie tiene fecha de baja. */
const PUEDE_IR_VACIA = new Set(['fecBaja']);
/** El importe que todos tienen que tener. En los demás, no tener es lo normal. */
const IMPORTE_DE_TODOS = new Set(['salBase']);

/** Los reportes que salen directo del Tabulado, una fila por legajo. `vacias`: si una columna de importes sin datos es un aviso. */
function reporteDelTabulado(id, { filas = r => r.rows || [], vacias = true } = {}) {
  return (results) => {
    const rows = filas(results);
    if (!rows.length) return null;
    const legajos = new Set(rows.map(r => r.legajo)).size;
    const out = [legajos === rows.length ? bien('Una fila por legajo, sin repetidos', plural(rows.length, 'fila', 'filas'))
      : mirar('Legajos repetidos', String(rows.length - legajos))];
    const sinDato = (v) => v === null || v === undefined || v === '';
    for (const c of EXPORT_CONTRACTS[id].columns) {
      if (!c.from.length || c.key === 'legajo' || PUEDE_IR_VACIA.has(c.key)) continue;
      const vacios = rows.filter(r => sinDato(r[c.key])).length, esImporte = c.type === 'num';
      // Una columna opcional sin asignar suele ser a propósito: se dice, y no cuenta como algo para mirar.
      if (vacios === rows.length) { if (!esImporte || vacias) out.push((c.necessity === NECESSITY.OBLIGATORIA ? mirar : dato)(`La columna ${c.label} sale vacía`)); }
      else if (esImporte) out.push(dato(`Total ${c.label}`, formatAmount(rows.reduce((s, r) => s + (r[c.key] || 0), 0))));
      if (vacios && vacios < rows.length && (!esImporte || IMPORTE_DE_TODOS.has(c.key))) out.push(mirar(`Legajos sin ${c.label}`, String(vacios)));
    }
    return out;
  };
}

const siCierra = (cierra, que, valor) => (cierra ? [bien(que, valor)] : []);   // si no cierra, el control ya lo avisa

/** Los avisos que el control muestra y no pasa por su resumen. */
const generales = (r) => (r.avisos?.generales || []).map(t => mirar(t));

/** Lo que cada control puede afirmar de su archivo, además de sus avisos. */
const FICHAS = {
  brutos_reporte: reporteDelTabulado('brutos_reporte'),
  gs_pers_reporte: reporteDelTabulado('gs_pers_reporte'),
  nr_reporte: reporteDelTabulado('nr_reporte', { filas: r => (r.rows || []).filter(reporteRowHasValue), vacias: false }),
  acreditaciones_reporte: (r) => [
    // `null`: el archivo no trae el TOTAL GENERAL y no hay contra qué cerrar. Una corrida vieja no trae el campo.
    ...siCierra(r.summary.totalGeneral !== null && Math.round(Math.abs(r.summary.diferencia) * 100) <= 1, 'El total coincide con el archivo de Axton', formatAmount(r.summary.totalOrigen)),
    dato('Listas de acreditación', String(r.summary.listas))],
  neteo_asiento_marval: (r) => (r.freno ? null : [
    ...siCierra(r.diferenciaAntes === 0, 'El detalle de Meta4 cuadra'), dato('Líneas del asiento', String((r.lineas || []).length))]),
  finadiet_asiento: (r) => siCierra(r.cierra, 'El Debe y el Haber cierran', formatAmount(r.asiento.totalDebe)),
  piano_asiento: (r) => [...siCierra(r.cierra, 'El Debe y el Haber cierran', formatAmount(r.totalDebe)), dato('Líneas del asiento', String((r.filas || []).length))],
  conta_desglosada: (r) => [...siCierra(r.cierra, 'La desglosada cierra', formatAmount(r.totalDebe)),
    ...siCierra(r.asiento?.cierraNeteado && r.asiento?.cierraBruto, 'El asiento cierra')],
  // Sus avisos van en una lista propia, con el nombre de cada uno: acá se dice cuántos son y no se repiten.
  gtn_gsma: (r) => [dato('Empleados en el archivo', String((r.empleados || []).length)),
    ...(r.avisos?.length ? [mirar('Avisos con su detalle en la solapa Resumen del control', String(r.avisos.length))] : [])],
  novedades_importador: (r) => [r.summary.cuadraImporte && r.summary.cuadraCantidad ? bien('El importador cuadra contra la planilla leída') : mirar('El importador no cuadra contra la planilla leída')],
  acumuladores_ganancias: () => [],
  saldo_vacaciones: (r) => generales(r),
  planilla_perfumistas: (r) => generales(r),
};
export const CONTROLES_QUE_ARMAN_ARCHIVO = Object.keys(FICHAS);

/**
 * @param {object} summary  el `summarize` del control
 * @returns {null | { puntos: { tono:'ok'|'warn'|'info', que:string, valor:string }[], paraMirar: number }}
 */
export function fichaDeEntrega(controlId, results, summary) {
  if (!FICHAS[controlId] || !results || results.error || summary?.sinControlar) return null;
  const propios = FICHAS[controlId](results);
  if (!propios) return null;
  const avisos = (summary?.insights || []).filter(i => i.type !== 'success' && !(controlId === 'gtn_gsma' && i.type === 'warning')).map(i => {
    // «Detalle descuadrado» + «en 160,00»: la tarjeta escribe primero el valor, y ahí la frase es una sola.
    const que = /^en /.test(i.label) ? `${i.value} ${i.label}` : i.label;
    return { tono: i.type === 'info' ? 'info' : 'warn', que: que.charAt(0).toUpperCase() + que.slice(1), valor: que === i.label ? String(i.value ?? '') : '' };
  });
  const ORDEN = { warn: 0, ok: 1, info: 2 };
  const puntos = [...propios, ...avisos].sort((a, b) => ORDEN[a.tono] - ORDEN[b.tono]);
  return { puntos, paraMirar: puntos.filter(p => p.tono === 'warn').length };
}
