// planillaEstandar.js — La planilla estándar de novedades: una fila por novedad, con la celda de la planilla del cliente de donde salió.
//
// La arma Claude con la skill «planilla-estandar-novedades», fuera de la app, a partir de la planilla que mandó el cliente. Sirve para
// cualquier cliente, tenga o no un formato escrito en `meta4PlanillasFormatos.js`. Tiene dos hojas:
//
//   Novedades          una fila por novedad: legajo, lo que dice el cliente, de qué celda sale, dónde va en Meta4 y con qué valor.
//   Control de origen  una fila por columna de la planilla del cliente: a qué concepto va, o por qué no se usa.
//
// Que la haya armado Claude no la hace cierta, así que acá se comprueba contra la planilla del cliente, celda por celda y sin IA:
//   · cada dato tiene que ser el que está en la celda que cita;
//   · en una columna de novedades, el número de una persona que nadie pasó se marca, salvo que «Control de origen» lo nombre;
//   · una columna con números que «Control de origen» no explica se marca.
// Sin la planilla del cliente no se puede comprobar: sale como aviso y el control no queda en verde.
//
// Los encabezados se buscan por su texto, no por su posición. Si falta uno, no se lee.

import { NoReconozco, plural, normTxt, vacia, corto, texto, numero, codigo, claveLegajo, fechaCelda, esFecha, letra, cel, celdaRef, col, hojasDe, grilla, base1904De } from './planillaCeldas.js';

export const NOMBRE_ESTANDAR = 'Planilla estándar de novedades';
const TOL = 0.01;

const COLUMNAS = {
  novedades: {
    legajo: 'legajo', novedad: 'novedad', dato: 'dato del cliente', desde: 'desde', hasta: 'hasta', hoja: 'pestana de origen', celda: 'celda',
    destino: 'donde va en meta4', concepto: 'concepto meta4', valor: 'valor para meta4',
  },
  origen: {
    hoja: 'pestana', columna: 'columna', novedad: 'novedad', concepto: 'concepto meta4', motivo: 'que es lo que no se uso', celdas: 'celdas de personas sin usar',
  },
};
/** Las que ayudan a leer y no cambian el control. */
const SIN_OBLIGACION = { unidad: 'unidad', empleado: 'n° de empleado', nombre: 'nombre', detalle: 'detalle' };
/** Dónde va cada novedad en Meta4 → contra qué tabla se compara. `ficha`: un dato que no se paga (el puesto), que la app no compara. */
const DESTINOS = { novedad: 'novedad', sueldo: 'sueldo', 'lo calcula meta4': 'calculado', ficha: 'ficha' };
/** Las novedades que mira el control de ausencias, por cómo empieza su nombre. */
const ES_AUSENCIA = /^(vacacion|licencia|ausencia)/;

const hojaDe = (wb, patron) => { const hs = hojasDe(wb, patron); return hs.length === 1 ? grilla(wb.Sheets[hs[0]], base1904De(wb)) : null; };
const encabezados = (g) => new Map((g?.[0] || []).map((v, i) => [normTxt(v), i + 1]).filter(([t]) => t));

/** ¿El libro es una planilla estándar? Por los encabezados de su hoja Novedades, no por el nombre del archivo. */
export function esEstandar(wb) {
  const t = encabezados(hojaDe(wb, '^novedades$'));
  return t.has(COLUMNAS.novedades.hoja) && t.has(COLUMNAS.novedades.dato);
}

/** Las filas de una hoja como objetos, con las columnas ubicadas por su encabezado. */
function filasDe(wb, patron, nombre, columnas, opcionales = {}) {
  const g = hojaDe(wb, patron);
  if (!g) throw new NoReconozco(`falta la hoja "${nombre}"`);
  const t = encabezados(g);
  const faltan = Object.values(columnas).filter(c => !t.has(c));
  if (faltan.length) throw new NoReconozco(`en la hoja "${nombre}" ${faltan.length === 1 ? 'falta la columna' : 'faltan las columnas'} ${faltan.map(c => `"${c}"`).join(', ')}`);
  const pos = Object.entries({ ...columnas, ...opcionales }).filter(([, c]) => t.has(c)).map(([k, c]) => [k, t.get(c)]);
  return g.slice(1).map((_, i) => ({ fila: i + 2, ...Object.fromEntries(pos.map(([k, c]) => [k, cel(g, i + 2, c)])) }))
    .filter(x => pos.some(([k]) => !vacia(x[k])));
}

/**
 * Lee la planilla estándar.
 * @returns {{ filas: object[], columnas: Map<string, object>, cubiertos: Set<number>, cubiertosAus: Set<number>, raras: [number, string][] }}
 *   filas: una por novedad, con `destino` (novedad, sueldo, calculado, ficha); columnas: lo que dice Control de origen, por 'hoja|columna'.
 */
export function leerEstandar(wb) {
  const filas = [], raras = [], cubiertos = new Set(), cubiertosAus = new Set();
  const cubre = (concepto, ausencia) => { cubiertos.add(concepto); if (ausencia) cubiertosAus.add(concepto); };
  for (const r of filasDe(wb, '^novedades$', 'Novedades', COLUMNAS.novedades, SIN_OBLIGACION)) {
    const mal = (que) => raras.push([r.fila, que]);
    const legajo = claveLegajo(r.legajo), destino = DESTINOS[normTxt(r.destino)], ref = celdaRef(r.celda);
    if (legajo === null) { mal('el legajo'); continue; }
    if (!destino) { mal('dónde va en Meta4'); continue; }
    if (!ref || vacia(r.hoja)) { mal('de qué celda sale'); continue; }
    const x = {
      legajo, destino, novedad: corto(r.novedad, 60), dato: numero(r.dato), unidad: corto(r.unidad, 40), detalle: corto(r.detalle, 120), fila: r.fila,
      hoja: texto(r.hoja).trim(), celda: ref[0].toUpperCase(), ids: [legajo, r.empleado, r.nombre].filter(v => !vacia(v)).map(normTxt),
      concepto: codigo(r.concepto), valor: numero(r.valor), desde: null, hasta: null, ausencia: ES_AUSENCIA.test(normTxt(r.novedad)),
    };
    const fechaMal = ['desde', 'hasta'].find(k => !vacia(r[k]) && (x[k] = fechaCelda(r[k])) === null);
    if (fechaMal) { mal(`la fecha «${fechaMal}»`); continue; }
    if (destino !== 'ficha') {
      if (x.concepto === null) { mal('el concepto de Meta4'); continue; }
      if (x.valor === null) { mal('el valor para Meta4'); continue; }
      if (x.dato === null) { mal('el dato del cliente'); continue; }
      if (destino !== 'novedad' && x.desde === null) { mal('desde cuándo'); continue; }
    }
    if (destino === 'novedad') cubre(x.concepto, x.ausencia);
    filas.push(x);
  }
  const columnas = new Map();
  for (const r of filasDe(wb, '^control de origen$', 'Control de origen', COLUMNAS.origen)) {
    if (vacia(r.hoja) || vacia(r.columna)) continue;
    const concepto = codigo(r.concepto);
    columnas.set(`${normTxt(r.hoja)}|${texto(r.columna).trim().toUpperCase()}`, {
      motivo: texto(r.motivo).trim(), celdas: new Set(texto(r.celdas).toUpperCase().match(/[A-Z]+\d+/g) || []),
    });
    if (concepto !== null && !filas.some(f => f.concepto === concepto && f.destino !== 'novedad')) cubre(concepto, ES_AUSENCIA.test(normTxt(r.novedad)));
  }
  return { filas, columnas, cubiertos, cubiertosAus, raras };
}

/** Una celda con hora o con más de dos decimales sigue siendo el mismo dato. */
const mismoNumero = (a, b) => a !== null && b !== null && Math.abs(a - b) <= TOL;

/**
 * La planilla estándar contra la del cliente, celda por celda.
 * @param {object} est - lo que devuelve `leerEstandar`
 * @param {{ nombre: string, wb: object }[]} originales - las planillas del cliente
 * @returns {{ comprobadas: number, distintas: any[][], sinPasar: any[][], sinExplicar: any[][], declaradas: string[], archivoDe: Map<object, string> }}
 *   distintas: el dato no es el de la celda; sinPasar: número de una persona en una columna de novedades que nadie pasó;
 *   sinExplicar: columna con números que Control de origen no explica; declaradas: las que Control de origen dice que no van.
 */
export function contraElOriginal(est, originales) {
  const hojas = originales.flatMap(({ nombre, wb }) => wb.SheetNames.map(h => ({ archivo: nombre, hoja: h.trim(), clave: normTxt(h), g: grilla(wb.Sheets[h], base1904De(wb)) })));
  const out = { comprobadas: 0, distintas: [], sinPasar: [], sinExplicar: [], declaradas: [], archivoDe: new Map() };
  const usadas = new Map(hojas.map(h => [h, new Set()]));
  const leer = (h, ref) => { const [, c, f] = celdaRef(ref); return cel(h.g, +f, col(c)); };
  for (const x of est.filas) {
    const suyas = hojas.filter(h => h.clave === normTxt(x.hoja));
    // Un texto (el puesto nuevo) no se compara: la fila sólo tiene que citar una celda con algo escrito.
    const h = suyas.find(s => (x.dato === null ? !vacia(leer(s, x.celda)) : mismoNumero(numero(leer(s, x.celda)), x.dato)));
    if (h) { out.comprobadas++; usadas.get(h).add(x.celda); out.archivoDe.set(x, h.archivo); continue; }
    const v = suyas.length ? leer(suyas[0], x.celda) : null;
    if (suyas.length) usadas.get(suyas[0]).add(x.celda);
    out.distintas.push([x.hoja, x.celda, x.fila, x.dato === null ? x.novedad : x.dato, !suyas.length ? 'no está esa hoja' : vacia(v) ? 'vacía' : numero(v) ?? corto(v)]);
  }
  for (const h of hojas) {
    const suyas = est.filas.filter(x => normTxt(x.hoja) === h.clave && usadas.get(h).has(x.celda));
    // Las personas de la hoja: la columna donde las filas usadas tienen su legajo, su número de empleado o su nombre.
    const votos = new Map();
    for (const x of suyas) (h.g[+celdaRef(x.celda)[2] - 1] || []).forEach((v, i) => { if (!vacia(v) && x.ids.includes(normTxt(claveLegajo(v) ?? v))) votos.set(i, (votos.get(i) || 0) + 1); });
    const quien = [...votos].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? null;
    const esPersona = (fila) => quien !== null && !vacia(fila[quien]) && !/\b(sub ?)?total(es)?\b/.test(normTxt(fila[quien]));
    const conNovedad = new Set(suyas.map(x => celdaRef(x.celda)[1].toUpperCase()));
    const numeros = new Map();
    h.g.forEach((fila, i) => fila.forEach((v, k) => { if (!esFecha(v) && numero(v)) numeros.set(letra(k + 1), [...(numeros.get(letra(k + 1)) || []), i + 1]); }));
    for (const [c, filas] of numeros) {
      const dicho = est.columnas.get(`${h.clave}|${c}`);
      const libres = filas.filter(f => !usadas.get(h).has(`${c}${f}`));
      if (conNovedad.has(c)) {
        for (const f of libres.filter(n => esPersona(h.g[n - 1]))) {
          if (dicho?.celdas.has(`${c}${f}`) && dicho.motivo) out.declaradas.push(`${h.hoja}!${c}${f}`);
          else out.sinPasar.push([h.hoja, `${c}${f}`, numero(cel(h.g, f, col(c)))]);
        }
      } else if (!dicho?.motivo) out.sinExplicar.push([h.hoja, c, libres.length]);
    }
  }
  return out;
}

/** Lo que no cerró, como avisos de lectura del control. */
export function avisosDeEstandar(est, control, nombre) {
  const xs = [];
  const aviso = (clave, titulo, hacer, columnas, filas, que) => xs.push({ clave: `planilla-${nombre}-${clave}`, titulo, hacer, tabla: { columnas, filas }, texto: que });
  if (est.raras.length) {
    aviso('filas', 'Filas de la planilla estándar sin leer', 'Completá lo que falta y volvé a subirla.', ['Hoja', 'Fila', 'Falta'], est.raras.map(([f, q]) => ['Novedades', f, q]),
      `${nombre}: ${plural(est.raras.length, 'fila no se pudo', 'filas no se pudieron')} leer (${est.raras.slice(0, 10).map(([f, q]) => `fila ${f}, ${q}`).join('; ')}). Esas novedades no se compararon.`);
  }
  const fichas = est.filas.filter(x => x.destino === 'ficha');
  if (fichas.length) {
    aviso('ficha', 'Cambios que no se pagan y la app no compara', 'Fijate que estén en la ficha de Meta4.', ['Legajo', 'Novedad', 'Detalle'], fichas.map(x => [x.legajo, x.novedad, x.detalle]),
      `${nombre}: ${plural(fichas.length, 'cambio va', 'cambios van')} en la ficha del empleado (${[...new Set(fichas.map(x => x.novedad))].join(', ')}): la app no los compara.`);
    xs[xs.length - 1].soloNovedades = true;   // un cambio de puesto no es una ausencia: en ese control no se pregunta de nuevo
  }
  if (!control) {
    xs.push({ clave: `planilla-${nombre}-sin-original`, titulo: 'La planilla estándar no se comprobó', hacer: 'Subí también la planilla que mandó el cliente.',
      texto: `${nombre}: falta la planilla del cliente. No se comprobó que la estándar diga lo mismo.` });
    return xs;
  }
  if (control.distintas.length) {
    aviso('distintas', 'La planilla estándar no dice lo mismo que la del cliente', 'Corregí la estándar y volvé a subirla.', ['Hoja', 'Celda', 'Fila de la estándar', 'Dice la estándar', 'Dice el cliente'], control.distintas,
      `${nombre}: ${plural(control.distintas.length, 'dato no es', 'datos no son')} el de la celda que cita: ${control.distintas.slice(0, 10).map(x => `${x[0]}!${x[1]}`).join(', ')}.`);
  }
  if (control.sinPasar.length) {
    aviso('sin-pasar', 'Novedades del cliente que no están en la planilla estándar', 'Agregalas a la estándar y volvé a subirla.', ['Hoja', 'Celda', 'Dice el cliente'], control.sinPasar,
      `${nombre}: ${plural(control.sinPasar.length, 'número de la planilla del cliente no está', 'números de la planilla del cliente no están')} en la estándar: ${control.sinPasar.slice(0, 10).map(x => `${x[0]}!${x[1]}`).join(', ')}.`);
  }
  if (control.sinExplicar.length) {
    aviso('sin-explicar', 'Columnas del cliente que la planilla estándar no explica', 'Si traen novedades, agregalas a la estándar.', ['Hoja', 'Columna', 'Números'], control.sinExplicar,
      `${nombre}: ${plural(control.sinExplicar.length, 'columna con números no está explicada', 'columnas con números no están explicadas')} en Control de origen: ${control.sinExplicar.slice(0, 10).map(x => `${x[0]}!${x[1]}`).join(', ')}.`);
  }
  return xs;
}
