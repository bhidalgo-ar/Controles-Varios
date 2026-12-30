// datosDelLegajo.js — Quién es cada legajo: el nombre y lo que ayuda a entender su recibo (D-230).
//
// Sale de los archivos de la corrida: en Meta4, de las tablas del paquete; en Axton, del Tabulado. Lo que no vino no se
// completa: la pantalla muestra lo que haya. En el resultado queda en `nombres` y `datosLegajo`, por legajo.

import { fechaPaquete } from '../parsers/meta4PaqueteParser.js';

const txt = (v) => String(v ?? '').trim();

/** Lo que dice la ficha de un legajo y dónde está en el paquete: la historia por legajo y el nombre de cada código. `dice`: cómo se reconoce por su nombre. */
export const CAMPOS_FICHA = [
  { k: 'convenio', que: 'convenio', los: 'los convenios', dice: /convenio/, historia: 'hist_convenios', col: 'ID_CONVENIO', catalogo: 'convenios', nombre: 'N_CONVENIO' },
  { k: 'categoria', que: 'categoría', los: 'las categorías', dice: /categor/, historia: 'hist_categor', col: 'ID_CATEGORIA', catalogo: 'categorias', nombre: 'N_CATEGORIA' },
  { k: 'cargo', que: 'puesto', los: 'los puestos', dice: /puesto|cargo/, historia: 'hist_puestos', col: 'ID_PUESTO', catalogo: 'puestos', nombre: 'N_PUESTO' },
];

/** De una historia por legajo, lo que valía a la fecha: `Map(legajo → id)`. Con dos vigentes, la que empezó última. */
export function vigentes(p, tabla, col, fecha) {
  const por = new Map();
  for (const r of p.tablas[tabla] || []) {
    const desde = fechaPaquete(r.FEC_INICIO) || '', hasta = fechaPaquete(r.FEC_FIN), id = txt(r[col]);
    if (!id || desde > fecha) continue;
    const leg = p.keyFn(r.ID_EMPLEADO), vigente = !hasta || hasta >= fecha, x = por.get(leg);
    if (!x || (vigente && !x.vigente) || (vigente === x.vigente && desde >= x.desde)) por.set(leg, { id, desde, vigente });
  }
  return por;
}
/** El nombre de un código, o nada: un código suelto no le dice nada a quien lo lee. */
export const nombresDeCodigo = (filas, id, nombre) => new Map((filas || []).map(r => [txt(r[id]), txt(r[nombre])]));

/**
 * @param {object} p  el paquete armado (`armarPaquete`)
 * @param {string[]} legajos  los que muestra el resultado
 * @param {string} fecha  último día del mes controlado
 * @returns {{ nombres: Record<string, string>, datosLegajo: Record<string, { convenio?: string, categoria?: string, cargo?: string, desde?: string }> }}
 */
export function datosDeLegajos(p, legajos, fecha) {
  const nombres = {}, datosLegajo = {}, son = new Set(legajos);
  const poner = (leg, k, v) => { if (v && son.has(leg)) (datosLegajo[leg] ||= {})[k] = v; };
  for (const r of p.tablas.empleados || []) {
    const leg = p.keyFn(r.ID_EMPLEADO), nombre = [r.APELLIDO_1, r.APELLIDO_2, r.NOMBRE].map(txt).filter(Boolean).join(' ');
    if (nombre && son.has(leg)) nombres[leg] = nombre;
  }
  for (const { k, historia, col, catalogo, nombre } of CAMPOS_FICHA) {
    if (!p.tablas[catalogo]) continue;
    const dice = nombresDeCodigo(p.tablas[catalogo], col, nombre);
    for (const [leg, x] of vigentes(p, historia, col, fecha)) poner(leg, k, dice.get(x.id));
  }
  // La antigüedad reconocida, si está cargada; si no, el ingreso. Con dos ingresos, el último.
  for (const leg of son) {
    const fase = (p.fases.get(leg) || []).filter(f => f.alta && f.alta <= fecha).sort((a, b) => a.alta.localeCompare(b.alta)).at(-1);
    poner(leg, 'desde', fase && (fase.antiguedad || fase.alta));
  }
  return { nombres, datosLegajo };
}

/** El resultado de un control del paquete, con quién es cada legajo que muestra. */
export function conDatosDelLegajo(res, p, period) {
  if (!res || res.error) return res;
  const legajos = [...new Set([...(res.filas || []), ...(res.miradas || [])].flatMap(f => [f.legajo, ...(f.impacto?.legajos || [])]).filter(Boolean))];
  const [a, m] = period.split('-').map(Number);
  return { ...res, ...datosDeLegajos(p, legajos, `${period}-${new Date(a, m, 0).getDate()}`) };
}

/** «7 años», «5 meses», «menos de un mes»: los que lleva cumplidos al último día del mes. */
function antiguedad(desde, period) {
  const [a, m, d] = desde.split('-').map(Number), [pa, pm] = period.split('-').map(Number);
  const meses = (pa - a) * 12 + (pm - m) + (d > new Date(pa, pm, 0).getDate() ? -1 : 0);
  if (!(meses >= 0)) return '';
  const de = (n, uno, muchos) => `${n} ${n === 1 ? uno : muchos}`;
  return `${meses >= 12 ? de(Math.floor(meses / 12), 'año', 'años') : meses ? de(meses, 'mes', 'meses') : 'menos de un mes'} de antigüedad`;
}

/** Lo que va debajo del nombre: «Comercio · Administrativo B · Cajero · 7 años de antigüedad». Vacío si no hay nada. */
export function textoDeLegajo(datos, period) {
  if (!datos) return '';
  const { convenio, categoria, cargo, desde } = datos;
  return [...new Set([convenio, categoria, cargo].filter(Boolean)), desde && antiguedad(desde, period)].filter(Boolean).join(' · ');
}
