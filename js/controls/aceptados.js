// aceptados.js — Los avisos que el liquidador puede dar por buenos, para que dejen de pintar el control.
//
// Son tres y no más, los que pidió Willy: el alta que todavía no se liquidó (Dotación), el cliente que no carga
// contratos (Vencimientos) y el empleado de un crudo anterior que no está en el último (Acumuladores Ganancias).
// No es el modo revisión (js/controls/decisiones.js): ahí responder no cambia el control, y acá sí.
//
// Lo aceptado se guarda con la corrida (`run.aceptados`) y el resultado queda intacto. `getControlRunResults` lo
// aplica al leer, así todas las pantallas ven el mismo color.

import { legajosDeFilas } from './consolidate.js';
import { periodToLabel } from '../utils/dates.js';

/** Los textos con los que cada control escribe el aviso; el control los toma de acá. */
export const CASO_ALTA_SIN_LIQUIDAR = 'Alta sin liquidar este mes';
export const CHEQUEO_AUSENTES = 'Los empleados de los crudos anteriores del año están en el último';
export const FALTAN_CONTRATOS = 'la tabla de contratos vino sin filas';

/** Un ingreso o un egreso por pase entre empresas: es un hallazgo, pero la cuenta de la dotación cierra igual. */
const PASES = new Set(['Liquidado el mes anterior y no este mes', 'Liquidado este mes sin estar el mes anterior']);

const plural = (n, uno, muchos) => `${n} ${n === 1 ? uno : muchos}`;
const frase = (texto) => `${String(texto ?? '').trim().replace(/[.\s]+$/, '')}.`;
const dmy = (iso) => iso.split('-').reverse().join('/');

/** "Aceptado por el liquidador el 10/12/2026: se paga en diciembre." */
export function textoAceptado({ at, nota }) {
  const dia = new Date(at).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  return `Aceptado por el liquidador el ${dia}${nota ? `: ${frase(nota)}` : '.'}`;
}

/** Una corrida vieja no guardó la fecha de alta aparte: está en la observación. */
const altaDe = (f) => f.alta ?? /Tiene alta el (\d{4}-\d{2}-\d{2})/.exec(f.obs || '')?.[1] ?? null;
const idAlta = (f) => `${f.legajo}|${altaDe(f)}`;
/** `persona` sólo viaja con varias empresas: ahí el legajo solo no alcanza para saber quién es. */
const claveDe = (x) => String(x.persona ?? x.legajo);
/** Con el nombre: si se controla una empresa por vez, el mismo legajo puede ser otra persona. */
const idAusente = (a) => `${claveDe(a)}|${String(a.nombre ?? '').trim().toUpperCase().replace(/\s+/g, ' ')}|${a.ultimoPeriodo}`;
const ID_CONTRATOS = 'sin-contratos';

/** controlId → cómo se nombran sus avisos y cómo se sacan del color los que están en `marcas` (id → marca). */
const CONTROLES = {
  m4p_dotacion: {
    avisos: (r) => (r.filas || []).filter(f => f.caso === CASO_ALTA_SIN_LIQUIDAR && altaDe(f)).map(f => ({
      id: idAlta(f), alcance: 'mes', texto: `Legajo ${f.legajo}: ingresó el ${dmy(altaDe(f))} y no tiene ningún pago en el mes.` })),
    aplicar(r, marcas) {
      const filas = r.filas.map(f => {
        const marca = f.caso === CASO_ALTA_SIN_LIQUIDAR && marcas.get(idAlta(f));
        return marca ? { ...f, alerta: false, aceptado: marca, obs: `${frase(f.obs)} ${textoAceptado(marca)}` } : f;
      });
      const n = filas.filter(f => f.aceptado).length;
      const legajosAlerta = legajosDeFilas(filas);
      const c = r.cuenta;
      const cuenta = c && { ...c, altas: c.altas - n, esperado: c.esperado - n, altasSinLiquidar: c.altasSinLiquidar - n };
      if (cuenta) cuenta.cuadra = cuenta.esperado === cuenta.actual && filas.every(f => !f.alerta || (PASES.has(f.caso) && f.sugerencia === 'explicado'));
      return { ...r, filas, legajosAlerta, conteos: { ...r.conteos, alertas: legajosAlerta.length }, ...(cuenta ? { cuenta } : {}),
        notasAceptadas: [`${plural(n, 'alta sin liquidar aceptada', 'altas sin liquidar aceptadas')} por el liquidador: no ${n === 1 ? 'cuenta' : 'cuentan'} para el color.`] };
    },
  },

  m4p_vencimientos: {
    avisos: (r) => (r.pisoAmarillo || r.contratosAceptados ? [{ id: ID_CONTRATOS, alcance: 'cliente',
      texto: r.sistema === 'axton' ? 'Los reportes de Axton no traen ningún contrato: no hay fechas de fin de contrato ni de prueba para mirar.'
        : 'Este cliente no tiene ningún contrato cargado en Meta4: no hay fechas de fin de contrato ni de prueba para mirar.' }] : []),
    aplicar(r, marcas) {
      const marca = marcas.get(ID_CONTRATOS);
      return { ...r, pisoAmarillo: false, contratosAceptados: marca, sinMirar: (r.sinMirar || []).filter(t => !t.startsWith(FALTAN_CONTRATOS)),
        notasAceptadas: [`${r.sistema === 'axton' ? 'Los reportes de Axton no traen contratos' : 'Sin ningún contrato cargado en Meta4'}. ${textoAceptado(marca)}`] };
    },
  },

  acumuladores_ganancias: {
    avisos: (r) => [...(r.ausentes || []), ...(r.ausentesAceptados || [])].map(a => ({ id: idAusente(a), alcance: 'año',
      texto: `Legajo ${a.legajo}${a.nombre ? `, ${a.nombre}` : ''}${a.empresa ? ` (${a.empresa})` : ''}: está en el crudo de ${periodToLabel(a.ultimoPeriodo)} y no en el de ${periodToLabel(r.mesProceso)}.` })),
    aplicar(r, marcas) {
      const aceptado = new Map(r.ausentes.filter(a => marcas.has(idAusente(a))).map(a => [claveDe(a), marcas.get(idAusente(a))]));
      const ausentes = r.ausentes.filter(a => !aceptado.has(claveDe(a)));
      const n = aceptado.size, faltan = ausentes.length;
      const delLiquidador = `${plural(n, 'aceptado', 'aceptados')} por el liquidador`;
      return { ...r, ausentes, ausentesAceptados: r.ausentes.filter(a => aceptado.has(claveDe(a))),
        checks: r.checks && { ...r.checks,
          issues: r.checks.issues.map(i => {
            const marca = i.type === 'ausenteUltimoCrudo' && aceptado.get(claveDe(i));
            return marca ? { ...i, sev: 'minor', aceptado: marca, why: 'Aceptado por el liquidador: no cuenta para el color.', sub: `${textoAceptado(marca)} ${i.why}` } : i;
          }),
          coherenceChecks: r.checks.coherenceChecks.map(c => (c.label !== CHEQUEO_AUSENTES ? c
            : { ...c, ok: !faltan, detail: faltan ? `${faltan === 1 ? 'falta 1' : `faltan ${faltan}`} y ${delLiquidador}` : delLiquidador })),
        },
        notasAceptadas: [`${plural(n, 'legajo', 'legajos')} de crudos anteriores que no ${n === 1 ? 'está en el último, aceptado' : 'están en el último, aceptados'} por el liquidador`] };
    },
  },
};

/**
 * Los avisos de este resultado que se pueden aceptar, estén o no aceptados.
 *
 * @returns {{ id:string, texto:string, alcance:'mes'|'cliente'|'año' }[]}  `id`: quién y qué, y no la posición. Si cambia
 *   la fecha de alta, o el mes desde el que falta, es otro aviso y hay que volver a mirarlo.
 */
export function avisosAceptables(controlId, results) {
  if (!results || results.error || results.roto) return [];
  return CONTROLES[controlId]?.avisos(results) ?? [];
}

const claveDeMarca = (m) => `${m.controlId}|${m.id}`;

/** De varias marcas del mismo aviso vale la última. */
function ultimas(marcas) {
  const out = new Map();
  for (const m of marcas) {
    const previa = out.get(claveDeMarca(m));
    if (!previa || String(m.at) >= String(previa.at)) out.set(claveDeMarca(m), m);
  }
  return [...out.values()];
}

/**
 * El resultado con lo aceptado afuera del color y del conteo, y a la vista. Devuelve otro objeto: el guardado no se
 * toca. Con nada aceptado devuelve el mismo.
 */
export function conAceptados(controlId, results, aceptados) {
  if (!Array.isArray(aceptados) || !aceptados.length || results?.notasAceptadas) return results;
  const marcas = new Map(ultimas(aceptados.filter(m => m.controlId === controlId)).filter(m => m.aceptado).map(m => [m.id, m]));
  return marcas.size && avisosAceptables(controlId, results).some(a => marcas.has(a.id))
    ? CONTROLES[controlId].aplicar(results, marcas) : results;
}

/** `marcas` puestas sobre lo que ya había en la corrida: una sola por aviso. */
export function conMarcas(aceptados, marcas) {
  const nuevas = new Set(marcas.map(claveDeMarca));
  return [...(aceptados || []).filter(m => !nuevas.has(claveDeMarca(m))), ...marcas];
}

const CUBRE = {
  mes: (m, period) => m.period === period,
  'año': (m, period) => String(m.period).slice(0, 4) === String(period).slice(0, 4),
  cliente: () => true,
};

/**
 * Lo aceptado que vale para una corrida nueva del mismo cliente. Manda la última marca de cada aviso entre todas las
 * corridas que alcanza, así que «volver a marcar» corta la herencia. Sólo entre corridas de las mismas empresas: lo que
 * se aceptó en una no lo miró nadie en la otra.
 *
 * @param {{ aceptados?: object[], empresas?: string[] }[]} corridas  todas las del cliente
 * @param {{ period:string, empresas?:string[] }} nueva
 */
export function heredarAceptados(corridas, { period, empresas }) {
  const corte = (xs) => [...(xs || [])].sort().join('|');
  return ultimas(corridas.filter(c => corte(c.empresas) === corte(empresas)).flatMap(c => (Array.isArray(c.aceptados) ? c.aceptados : [])).filter(m => CUBRE[m.alcance]?.(m, period))).filter(m => m.aceptado);
}
