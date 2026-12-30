// cambiosDeFicha.js — Los cambios de puesto, categoría y convenio de un legajo (D-241).
//
// No se pagan, así que ningún total los muestra: un cambio que el cliente pidió y nadie cargó pasa de largo. Se miran de
// dos formas: contra lo que pidió el cliente (planilla estándar, en meta4PaquetePlanillas.js) y contra lo que el legajo
// tenía antes (Dotación). En Meta4 salen de las historias del paquete; en Axton, del Tabulado de los dos meses.

import { fechaPaquete } from '../parsers/meta4PaqueteParser.js';
import { normTxt } from './planillaCeldas.js';
import { CAMPOS_FICHA, vigentes, nombresDeCodigo } from './datosDelLegajo.js';

/** De qué dato de la ficha habla una novedad: por su nombre. `null`: uno que el paquete no trae (el área, el centro de costo). */
export const campoDe = (novedad) => { const t = normTxt(novedad); return CAMPOS_FICHA.find(c => c.dice.test(t)) || null; };

const tablasDe = (p, c) => (Array.isArray(p.tablas[c.historia]) && Array.isArray(p.tablas[c.catalogo]) ? nombresDeCodigo(p.tablas[c.catalogo], c.col, c.nombre) : null);
const llano = (t) => normTxt(t).replace(/[^a-z0-9ñ]+/g, ' ').trim();
const mismo = (a, b) => llano(a) !== '' && llano(a) === llano(b);

/** «Puesto nuevo (antes: puesto viejo)», como lo escribe la planilla estándar en Detalle. */
export function leerCambio(detalle) {
  const m = /^(.*?)\s*(?:\(\s*antes\s*:?\s*(.*?)\s*\)\s*)?$/i.exec(String(detalle ?? '').trim());
  return { pedido: m[1], antes: m[2] || '' };
}

/**
 * Un cambio que pidió el cliente contra la ficha de Meta4 el día `dia`.
 * @returns {{ falta: string } | { esta: 'igual'|'viejo'|'otro', ahora: string, desde: string|null, existe: boolean }}
 *   `falta`: por qué no se puede comparar. `viejo`: sigue el dato anterior. `otro`: cambió, y no es el que pidió.
 */
export function contraLaFicha(p, { novedad, pedido, antes }, legajo, dia, reciente) {
  const campo = campoDe(novedad);
  if (!campo) return { falta: 'el paquete no trae ese dato' };
  const dice = tablasDe(p, campo);
  if (!dice) return { falta: `el paquete no trae ${campo.los}` };
  if (!pedido) return { falta: 'la planilla no dice cuál es el nuevo' };
  const x = vigentes(p, campo.historia, campo.col, dia).get(legajo), ahora = x ? dice.get(x.id) || `código ${x.id}` : '';
  const existe = [...dice.values()].some(n => mismo(n, pedido)), base = { ahora, desde: x?.desde || null, existe };
  if (mismo(ahora, pedido)) return { esta: 'igual', ...base };
  return { esta: x && x.desde >= reciente && !mismo(ahora, antes) ? 'otro' : 'viejo', ...base };
}

/**
 * Los cambios que empiezan a regir entre dos fechas. El primer dato de un ingreso no es un cambio.
 * @param {{ desde: string, hasta: string, vistos?: { hasta: string, cierre: string } }} o  `vistos`: lo que rige hasta esa
 *   fecha y ya estaba cargado al cierre del mes anterior salió en el control de ese mes. Sin la fecha de carga, no se sabe y va.
 * @returns {{ legajo: string, campo: object, antes: string, ahora: string, desde: string }[]}  `antes` vacío: el paquete no lo trae
 */
export function cambiosDeFicha(p, { desde, hasta, vistos = null }) {
  if (p.tablas.cambios_ficha) return p.tablas.cambios_ficha.map(c => ({ ...c, legajo: p.keyFn(c.ID_EMPLEADO), campo: CAMPOS_FICHA.find(x => x.k === c.campo) }));
  const out = [];
  for (const campo of CAMPOS_FICHA) {
    const dice = tablasDe(p, campo);
    if (!dice) continue;
    const por = new Map();
    for (const r of p.tablas[campo.historia]) {
      const leg = p.keyFn(r.ID_EMPLEADO), ini = fechaPaquete(r.FEC_INICIO), id = String(r[campo.col] ?? '').trim();
      if (!ini || !id) continue;
      if (!por.has(leg)) por.set(leg, []);
      por.get(leg).push({ ini, id, alta: fechaPaquete(r.FEC_ALTA_EMPLEADO), cargado: fechaPaquete(r.FEC_ULT_ACTUALIZAC) });
    }
    const nombre = (id) => dice.get(id) || `código ${id}`;
    for (const [legajo, xs] of por) {
      xs.sort((a, b) => a.ini.localeCompare(b.ini)).forEach((x, i) => {
        if (x.ini < desde || x.ini > hasta) return;
        if (vistos && x.cargado && x.ini <= vistos.hasta && x.cargado <= vistos.cierre) return;
        const previo = xs[i - 1], alta = x.alta || (p.fases.get(legajo) || []).map(f => f.alta).filter(Boolean).sort().at(-1);
        if (previo ? previo.id === x.id : !alta || alta >= x.ini) return;
        out.push({ legajo, campo, antes: previo ? nombre(previo.id) : '', ahora: nombre(x.id), desde: x.ini });
      });
    }
  }
  return out;
}

/** En Axton no hay historia: el dato del Tabulado de este mes contra el del mes anterior. Lo que uno de los dos no trae no se compara. */
export function cambiosEntreMeses(fichas, antes, ahora) {
  const a = fichas.get(antes), b = fichas.get(ahora);
  if (!a || !b) return null;
  return [...b].flatMap(([clave, x]) => CAMPOS_FICHA.flatMap(({ k }) => {
    const y = a.get(clave)?.[k];
    return y && x[k] && !mismo(y, x[k]) ? [{ ID_EMPLEADO: clave, campo: k, antes: y, ahora: x[k], desde: null }] : [];
  }));
}
