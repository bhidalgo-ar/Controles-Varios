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
// Un dato escrito como texto ('1$500', 'SI', 'agregar 1 día') cuenta igual que un número (D-243).
//
// Con varias planillas del cliente, «Archivo de origen» dice de cuál sale cada dato: la misma pestaña puede estar en más de una. Un archivo
// que no se usa (la versión que otra reemplaza) va en «Control de origen» con el archivo y el motivo, sin pestaña ni columna.
// Sin la planilla del cliente no se puede comprobar: sale como aviso y el control no queda en verde.
//
// Los encabezados se buscan por su texto, no por su posición. Si falta uno, no se lee.

import { NoReconozco, plural, normTxt, vacia, corto, texto, numero, codigo, claveLegajo, sinCeros, fechaCelda, esFecha, letra, cel, celdaRef, col, textoConDato, textoConAlgo, diceNumero, hojasDe, grilla, base1904De } from './planillaCeldas.js';

export const NOMBRE_ESTANDAR = 'Planilla estándar de novedades';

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
const SIN_OBLIGACION = { unidad: 'unidad', empleado: 'n° de empleado', nombre: 'nombre', detalle: 'detalle', archivo: 'archivo de origen', conceptoAx: 'concepto axton', valorAx: 'valor para axton' };
/** Dónde va cada novedad en Meta4 → contra qué tabla se compara. `ficha`: un dato que no se paga (el puesto): va contra la ficha del legajo (D-241). */
const DESTINOS = { novedad: 'novedad', sueldo: 'sueldo', 'lo calcula meta4': 'calculado', ficha: 'ficha' };
/** Las novedades que mira el control de ausencias, por cómo empieza su nombre. */
const ES_AUSENCIA = /^(vacacion|licencia|ausencia)/;

const hojaDe = (wb, patron) => { const hs = hojasDe(wb, patron); return hs.length === 1 ? grilla(wb.Sheets[hs[0]], base1904De(wb)) : null; };
/** El nombre de un archivo para compararlo: sin la extensión de Excel (un punto en el nombre, 'V1.1', no es una extensión). */
const nombreDe = (v) => normTxt(v).split(/[\\/]/).pop();
const claveArchivo = (v) => nombreDe(v).replace(/\.(xls[xmb]?|csv|ods)$/, '');
const sinCopia = (clave) => clave.replace(/ ?\(\d+\)$/, '');
const encabezados = (g) => new Map((g?.[0] || []).map((v, i) => [normTxt(v), i + 1]).filter(([t]) => t));

/** Dos sumas iguales, con el redondeo de los decimales de Excel. */
const UN_CENTAVO = 0.011;
/** ¿Dos palabras de un nombre son la misma, con un error de tipeo? */
const parecidas = (a, b) => a === b || a.slice(0, 4) === b.slice(0, 4) || (a.length > 5 && b.length > 5 && a.slice(-5) === b.slice(-5));

/** Las celdas que nombra un texto: 'D11, D14:D20'. Un rango sirve cuando son miles y no entran en una celda. */
function celdasDe(v) {
  const s = texto(v).toUpperCase(), out = new Set(s.match(/[A-Z]+\d+/g) || []);
  for (const [, c, a, b] of s.matchAll(/([A-Z]+)(\d+):\1(\d+)/g)) for (let i = +a; i <= Math.min(+b, 1048576); i++) out.add(`${c}${i}`);
  return out;
}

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
 * @returns {{ filas: object[], sueltas: object[], soloAxton: object[], columnas: Map<string, object>, cubiertos: Set<number>, cubiertosAus: Set<number>, raras: [number, string][], sinUsar: Map<string, [string, string]> }}
 *   filas: una por novedad, con `destino` (novedad, sueldo, calculado, ficha); sueltas: las que no se pueden comparar contra Meta4 (les falta algo, o
 *   van sólo en Axton) e igual se comprueban contra su celda; soloAxton: las de Axton; columnas: lo que dice Control de origen, por 'archivo|hoja|columna' (sin archivo, '|hoja|columna');
 *   sinUsar: los archivos que Control de origen dice que no se usan, con el motivo.
 */
export function leerEstandar(wb) {
  const filas = [], sueltas = [], raras = [], cubiertos = new Set(), cubiertosAus = new Set();
  let soloAxton = [];
  const cubre = (concepto, ausencia) => { cubiertos.add(concepto); if (ausencia) cubiertosAus.add(concepto); };
  for (const r of filasDe(wb, '^novedades$', 'Novedades', COLUMNAS.novedades, SIN_OBLIGACION)) {
    const mal = (que) => raras.push([r.fila, que]);
    const legajo = claveLegajo(r.legajo), destino = DESTINOS[normTxt(r.destino)], ref = celdaRef(r.celda);
    if (!destino) { mal('dónde va en Meta4'); continue; }
    if (!ref || vacia(r.hoja)) { mal('de qué celda sale'); continue; }
    const x = {
      legajo, destino, nombre: normTxt(r.nombre), conceptoAx: texto(r.conceptoAx).trim(), novedad: corto(r.novedad, 60), dato: numero(r.dato), unidad: corto(r.unidad, 40), detalle: corto(r.detalle, 120), fila: r.fila,
      hoja: texto(r.hoja).trim(), archivo: texto(r.archivo).trim(), celda: ref[0].toUpperCase(), ids: [legajo, r.empleado, r.nombre].filter(v => !vacia(v)).map(v => normTxt(claveLegajo(v) ?? v)),
      concepto: codigo(r.concepto), valor: numero(r.valor), valorAx: numero(r.valorAx), desde: null, hasta: null, ausencia: ES_AUSENCIA.test(normTxt(r.novedad)),
    };
    if (legajo === null) { mal('el legajo'); sueltas.push(x); continue; }
    const fechaMal = ['desde', 'hasta'].find(k => !vacia(r[k]) && (x[k] = fechaCelda(r[k])) === null);
    if (fechaMal) { mal(`la fecha «${fechaMal}»`); sueltas.push(x); continue; }
    if (destino !== 'ficha') {
      const falta = x.concepto === null ? 'el concepto de Meta4' : x.valor === null ? 'el valor para Meta4' : x.dato === null ? 'el dato del cliente'
        : destino !== 'novedad' && x.desde === null ? 'desde cuándo' : null;
      if (falta) {
        // Un cliente que está sólo en Axton: lo de Meta4 va vacío y lo de Axton, completo. Una licencia puede traer las fechas y no la cantidad.
        const deAxton = vacia(r.concepto) && vacia(r.valor) && !vacia(r.conceptoAx) && !/^\[falta/i.test(x.conceptoAx) && x.valorAx !== null && (destino === 'novedad' || x.desde !== null);
        if (deAxton && (x.dato !== null || (x.desde && x.hasta))) soloAxton.push(x); else mal(falta);
        sueltas.push(x);
        continue;
      }
    }
    if (destino === 'novedad') cubre(x.concepto, x.ausencia);
    filas.push(x);
  }
  const columnas = new Map(), sinUsar = new Map();
  for (const r of filasDe(wb, '^control de origen$', 'Control de origen', COLUMNAS.origen, { archivo: SIN_OBLIGACION.archivo, titulo: 'titulo' })) {
    if (vacia(r.hoja) && vacia(r.columna) && !vacia(r.archivo) && !vacia(r.motivo)) { sinUsar.set(nombreDe(r.archivo), [texto(r.archivo).trim(), texto(r.motivo).trim()]); continue; }
    if (vacia(r.hoja) || vacia(r.columna)) continue;
    const concepto = codigo(r.concepto);
    columnas.set(`${nombreDe(r.archivo)}|${normTxt(r.hoja)}|${texto(r.columna).trim().toUpperCase()}`, {
      archivo: texto(r.archivo).trim(), hoja: texto(r.hoja).trim(), titulo: normTxt(r.titulo), motivo: texto(r.motivo).trim(), concepto, ficha: concepto === null ? texto(r.novedad).trim() : '', celdas: celdasDe(r.celdas),
    });
    if (concepto !== null && !filas.some(f => f.concepto === concepto && f.destino !== 'novedad')) cubre(concepto, ES_AUSENCIA.test(normTxt(r.novedad)));
  }
  // Si Control de origen manda esa columna a un concepto de Meta4, lo que está vacío es un olvido.
  const deMeta4 = (x) => { const c = `|${normTxt(x.hoja)}|${celdaRef(x.celda)[1].toUpperCase()}`; return (columnas.get(nombreDe(x.archivo) + c) ?? columnas.get(c))?.concepto; };
  for (const x of soloAxton.filter(deMeta4)) raras.push([x.fila, 'el concepto de Meta4']);
  soloAxton = soloAxton.filter(x => !deMeta4(x));
  return { filas, sueltas, soloAxton, columnas, cubiertos, cubiertosAus, raras, sinUsar };
}

/** Un importe o una cantidad sola, escrita como texto: '$ 1800', '16 hs'. */
const SOLO_IMPORTE = /^[-$\d.,\s]+(hs?|horas?|dias?|%)?\.?$/;
/** Una fila de totales: lo primero que dice es «Total», y hay algo más al lado. */
const esTotal = (fila) => { const xs = fila.filter(v => !vacia(v)); return xs.length > 1 && /^(sub ?)?total(es)?\b/.test(normTxt(xs[0])); };
/**
 * La fila de los títulos de una hoja (desde 0), o -1: la que más coincide con los «Título» de Control de origen. En una hoja de la que no
 * sale ninguna novedad y nadie explicó, la primera con dos textos o más y sin números, si hay filas debajo. Ante la duda, -1: se marca de más.
 */
function filaDeTitulos(g, tituloDe, sinNovedades) {
  const iguales = g.map(fila => fila.filter((v, k) => !vacia(v) && normTxt(v) === tituloDe(k)).length), max = Math.max(0, ...iguales);
  if (max || !sinNovedades) return max ? iguales.indexOf(max) : -1;
  const llenas = (fila) => fila.filter(v => !vacia(v)).length;
  const i = g.findIndex(fila => fila.filter(v => typeof v === 'string' && !vacia(v)).length >= 2);
  return i >= 0 && !g[i].some(v => numero(v) !== null || /^[\d.,]+ ?\$/.test(normTxt(v))) && g.slice(i + 1).some(f => llenas(f) >= 2) ? i : -1;
}

/**
 * La planilla estándar contra la del cliente, celda por celda.
 * @param {object} est - lo que devuelve `leerEstandar`
 * @param {{ nombre: string, wb: object }[]} originales - las planillas del cliente
 * @returns {{ comprobadas: number, distintas: any[][], enTexto: any[][], sinPasar: any[][], sinPersona: any[][], repetidas: any[][], nombres: any[][], otraPersona: any[][], sinExplicar: any[][], declaradas: string[], faltan: any[][],
 *   sinArchivo: any[][], sinUsar: { nombre: string, motivo: string }[], archivoDe: Map<object, string> }}
 *   distintas: el dato no es el de la celda; enTexto: el dato salió de una frase y lo confirma una persona;
 *   sinPasar: dato de una persona en una columna de novedades que nadie pasó; sinExplicar: columna con datos que Control de origen no explica;
 *   sinPersona: número suelto en una columna de novedades, en una fila sin persona; repetidas: la misma novedad dos veces; nombres: un legajo con dos personas;
 *   otraPersona: la celda que cita está en la fila de otro legajo;
 *   declaradas: las que Control de origen dice que no van; faltan: archivos que la estándar cita y no se subieron;
 *   sinArchivo: pestañas que están en varios archivos y la estándar no dice de cuál; sinUsar: los que Control de origen dice que no se usan.
 */
export function contraElOriginal(est, originales) {
  const out = { comprobadas: 0, distintas: [], enTexto: [], sinPasar: [], sinPersona: [], repetidas: [], nombres: [], otraPersona: [], sinExplicar: [], declaradas: [], faltan: [], sinArchivo: [], sinUsar: [], archivoDe: new Map() };
  const subidos = originales.map(o => ({ ...o, clave: claveArchivo(o.nombre) }));
  const filas = [...est.filas, ...est.sueltas];
  const citas = [...filas, ...est.columnas.values()];
  const nombradas = new Set([...citas.map(x => claveArchivo(x.archivo)).filter(Boolean), ...[...est.sinUsar.keys()].map(claveArchivo)]);
  const nombradasEnteras = new Set([...citas.map(x => nombreDe(x.archivo)), ...est.sinUsar.keys()]);
  /** El archivo subido que nombra la estándar. El "(1)" que agrega el navegador no lo cambia, si no hay otro con el que confundirlo. */
  const subidoDe = (nombre) => {
    const clave = claveArchivo(nombre), justo = subidos.find(s => nombreDe(s.nombre) === nombreDe(nombre)), iguales = subidos.filter(s => s.clave === clave);
    if (justo || iguales.length) return justo || (iguales.length === 1 && !nombradasEnteras.has(nombreDe(iguales[0].nombre)) ? iguales[0] : null);
    const parecidos = subidos.filter(s => sinCopia(s.clave) === sinCopia(clave));
    return parecidos.length === 1 && [...nombradas].filter(n => sinCopia(n) === sinCopia(clave)).length === 1 ? parecidos[0] : null;
  };
  const fuera = new Map([...est.sinUsar].map(([clave, [, motivo]]) => [subidoDe(clave), motivo]).filter(([s]) => s));
  for (const [s, motivo] of fuera) out.sinUsar.push({ nombre: s.nombre, motivo });
  const enUso = subidos.filter(s => !fuera.has(s));
  const hojas = enUso.flatMap(s => s.wb.SheetNames.map(h => ({ de: s, archivo: s.nombre, hoja: h.trim(), clave: normTxt(h), g: grilla(s.wb.Sheets[h], base1904De(s.wb)) })));
  for (const h of hojas) {
    h.repetida = hojas.some(o => o !== h && o.clave === h.clave);
    h.rotulo = h.repetida ? `${h.archivo}, ${h.hoja}` : h.hoja;
  }
  const lasDe = (x) => hojas.filter(h => h.clave === normTxt(x.hoja) && (!x.archivo || h.de === subidoDe(x.archivo)));

  for (const nombre of new Set(citas.map(x => x.archivo).filter(a => a && !subidoDe(a)))) out.faltan.push([nombre, filas.filter(x => x.archivo === nombre).length]);
  for (const clave of new Set(citas.filter(x => !x.archivo && lasDe(x).length > 1).map(x => normTxt(x.hoja)))) {
    const suyas = hojas.filter(h => h.clave === clave);
    out.sinArchivo.push([suyas[0].hoja, suyas.map(h => h.archivo).join(', '), filas.filter(x => !x.archivo && normTxt(x.hoja) === clave).length]);
  }

  const usadas = new Map(hojas.map(h => [h, new Set()])), filasDeHoja = new Map(hojas.map(h => [h, []]));
  const usar = (h, x) => { usadas.get(h).add(x.celda); filasDeHoja.get(h).push(x); };
  const leer = (h, ref) => { const [, c, f] = celdaRef(ref); return cel(h.g, +f, col(c)); };
  // Un texto (el puesto nuevo) no se compara: la fila sólo tiene que citar una celda con algo escrito.
  const dice = (h, x) => { const v = leer(h, x.celda); return x.dato === null ? (vacia(v) ? null : x.destino === 'ficha' ? 'igual' : 'revisar') : diceNumero(v, x.dato); };
  for (const x of filas) {
    if (x.archivo && !subidoDe(x.archivo)) continue;
    const suyas = lasDe(x), h = suyas.find(s => dice(s, x) === 'igual') || suyas.find(s => dice(s, x));
    if (h) {
      out.comprobadas++; usar(h, x); out.archivoDe.set(x, h.archivo);
      if (dice(h, x) === 'revisar') out.enTexto.push([h.rotulo, x.celda, corto(leer(h, x.celda), 120), x.dato ?? x.novedad]);
      continue;
    }
    const v = suyas.length ? leer(suyas[0], x.celda) : null;
    if (suyas.length) usar(suyas[0], x);
    const noUsada = x.archivo && fuera.has(subidoDe(x.archivo));
    out.distintas.push([suyas[0]?.rotulo ?? x.hoja, x.celda, x.fila, x.dato === null ? x.novedad : x.dato,
      noUsada ? 'esa planilla no se usa' : !suyas.length ? 'no está esa hoja' : vacia(v) ? 'vacía' : numero(v) ?? corto(v)]);
  }
  for (const h of hojas) {
    const suyas = filasDeHoja.get(h);
    // Las personas de la hoja: la columna donde las filas usadas tienen su legajo, su número de empleado o su nombre.
    const votos = new Map();
    for (const x of suyas) (h.g[+celdaRef(x.celda)[2] - 1] || []).forEach((v, i) => { if (!vacia(v) && x.ids.includes(normTxt(claveLegajo(v) ?? v))) votos.set(i, (votos.get(i) || 0) + 1); });
    const quien = [...votos].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? null;
    const esPersona = (fila) => quien !== null && !vacia(fila[quien]) && !/\b(sub ?)?total(es)?\b/.test(normTxt(fila[quien]));
    const conNovedad = new Set(suyas.map(x => celdaRef(x.celda)[1].toUpperCase()));
    const dichoDe = (c) => [...est.columnas].find(([k, d]) => d.archivo && k.endsWith(`|${h.clave}|${c}`) && h.de === subidoDe(d.archivo))?.[1] ?? est.columnas.get(`|${h.clave}|${c}`);
    const ancho = h.g[0]?.length || 0, titulos = filaDeTitulos(h.g, (k) => dichoDe(letra(k + 1))?.titulo, !suyas.length);
    // Los títulos no son datos, tampoco si la fila se repite más abajo. Arriba de ellos cuentan una nota suelta, una fila con legajo y un «1$500».
    const esDeTitulos = h.g.map((fila, i) => titulos >= 0 && (i === titulos || (!fila.some(v => numero(v) !== null)
      && fila.filter((v, k) => !vacia(v) && normTxt(v) === normTxt(h.g[titulos][k])).length >= 2)));
    const conLegajo = (fila) => quien !== null && claveLegajo(fila[quien]) !== null;
    const esDato = (fila, i, v) => !esDeTitulos[i] && !(esTotal(fila) && !conLegajo(fila) && SOLO_IMPORTE.test(normTxt(v)))
      && (i > titulos || conLegajo(fila) || fila.filter(x => !vacia(x)).length === 1 || /^[\d.,]+ ?\$/.test(normTxt(v)));
    for (const x of suyas) {
      const fila = h.g[+celdaRef(x.celda)[2] - 1] || [], suyo = quien === null ? null : claveLegajo(fila[quien]);
      // Una tabla al costado o una nota que lo nombra trae su propio legajo en la misma fila.
      const suya = () => fila.some(v => x.ids.includes(normTxt(claveLegajo(v) ?? v)) || (typeof v === 'string' && (v.match(/\d+/g) || []).some(n => x.ids.includes(sinCeros(n)))));
      if (suyo !== null && x.legajo !== null && !suya()) out.otraPersona.push([x.fila, x.legajo, h.rotulo, x.celda, suyo]);
    }
    // Un pie sin la palabra «Total»: una fila sin nada escrito donde un número es la suma de su columna. Se calla sólo lo que suma.
    const pie = new Set();
    for (let k = 0; k < ancho; k++) {
      let suma = 0, n = 0;
      h.g.forEach((fila, i) => {
        const v = i > titulos && !esFecha(fila[k]) ? numero(fila[k]) : null;
        if (!v) return;
        if (n && !esPersona(fila) && !fila.some(x => typeof x === 'string' && !vacia(x) && numero(x) === null) && Math.abs(v - suma) <= UN_CENTAVO) {
          pie.add(`${k}|${i}`);
          if (n > 1) pie.add(i);
          return;
        }
        suma += v; n++;
      });
    }
    for (let k = 0; k < ancho; k++) {
      const c = letra(k + 1), dicho = dichoDe(c), libres = [], sueltos = [];
      let datos = 0;
      h.g.forEach((fila, i) => {
        const v = fila[k], esNumero = !esFecha(v) && !!numero(v) && (i !== titulos || conLegajo(fila)), enTexto = !esNumero && !vacia(v) && esDato(fila, i, v);
        if (esNumero || (enTexto && textoConDato(v))) datos++;
        const persona = esPersona(fila);
        if (!conNovedad.has(c) || usadas.get(h).has(`${c}${i + 1}`)) return;
        if (esNumero ? persona : enTexto && (textoConDato(v) || (persona && textoConAlgo(v)))) libres.push([i + 1, v]);
        else if (esNumero && i > titulos && !(pie.has(i) && pie.has(`${k}|${i}`)) && numero(v) !== dicho?.concepto && !fila.some(x => /\btotal(es)?\b/.test(normTxt(x)))) sueltos.push([i + 1, v]);
      });
      if (conNovedad.has(c)) {
        for (const [n, v] of libres) {
          if (dicho?.celdas.has(`${c}${n}`) && dicho.motivo) out.declaradas.push(`${h.rotulo}!${c}${n}`);
          else out.sinPasar.push([h.rotulo, `${c}${n}`, numero(v) ?? corto(v, 120)]);
        }
        for (const [n, v] of sueltos) if (!(dicho?.celdas.has(`${c}${n}`) && dicho.motivo)) out.sinPersona.push([h.rotulo, `${c}${n}`, numero(v)]);
      } else if (datos && !dicho?.motivo) out.sinExplicar.push([h.rotulo, c, datos]);
    }
  }
  const vistas = new Map(), nombres = new Map();
  for (const x of filas.filter(f => f.legajo)) {
    const k = [x.legajo, x.destino, x.concepto ?? x.conceptoAx, normTxt(x.novedad), x.dato, x.valor, x.desde, x.hasta, normTxt(x.detalle)].join('|');
    if (vistas.has(k)) out.repetidas.push([x.legajo, x.novedad, x.dato, `${vistas.get(k).hoja}!${vistas.get(k).celda}`, `${x.hoja}!${x.celda}`]); else vistas.set(k, x);
    const ns = nombres.get(x.legajo) || new Map(), palabras = x.nombre.match(/[a-zñ]{3,}/g) || [];
    if (palabras.length && ![...ns.values()].some(ps => ps.some(p => palabras.some(q => parecidas(p, q))))) ns.set(x.nombre, palabras);
    nombres.set(x.legajo, ns);
  }
  for (const [legajo, ns] of nombres) if (ns.size > 1) out.nombres.push([legajo, [...ns.keys()].join(' / ')]);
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
  if (est.soloAxton.length) {
    aviso('solo-axton', 'Novedades que van sólo en Axton', 'Comparalas contra lo cargado en Axton.', ['Fila', 'Legajo', 'Novedad', 'Dice el cliente', 'Concepto Axton', 'Valor para Axton'],
      est.soloAxton.map(x => [x.fila, x.legajo, x.novedad, x.dato, x.conceptoAx, x.valorAx]),
      `${nombre}: ${plural(est.soloAxton.length, 'novedad va', 'novedades van')} sólo en Axton. Se comprobaron contra la planilla del cliente, no contra lo cargado.`);
  }
  if (!control) {
    xs.push({ clave: `planilla-${nombre}-sin-original`, titulo: 'La planilla estándar no se comprobó', hacer: 'Subí también la planilla que mandó el cliente.',
      texto: `${nombre}: falta la planilla del cliente. No se comprobó que la estándar diga lo mismo.` });
    return xs;
  }
  if (control.faltan.length) {
    aviso('faltan', 'Falta una planilla del cliente', 'Subila junto con las otras.', ['Archivo', 'Datos sin comprobar'], control.faltan,
      `${nombre}: ${plural(control.faltan.length, 'archivo que cita no se subió', 'archivos que cita no se subieron')}: ${control.faltan.map(x => x[0]).join(', ')}.`);
  }
  if (control.sinArchivo.length) {
    aviso('sin-archivo', 'La planilla estándar no dice de qué archivo sale cada dato', 'Completá «Archivo de origen» y volvé a subirla.', ['Hoja', 'Está en', 'Datos'], control.sinArchivo,
      `${nombre}: ${plural(control.sinArchivo.length, 'hoja está', 'hojas están')} en más de un archivo y la estándar no dice de cuál sale: ${control.sinArchivo.map(x => x[0]).join(', ')}.`);
  }
  if (control.sinUsar.length) {
    aviso('sin-usar', 'Planillas del cliente que no se usaron', 'Confirmá que otra la reemplaza.', ['Archivo', 'Por qué'], control.sinUsar.map(x => [x.nombre, x.motivo]),
      `${nombre}: no se controló ${control.sinUsar.map(x => `${x.nombre} (${x.motivo})`).join(', ')}.`);
  }
  if (control.enTexto.length) {
    aviso('en-texto', 'Datos sacados de un texto', 'Leé el texto y confirmá el número.', ['Hoja', 'Celda', 'Dice el cliente', 'Dice la estándar'], control.enTexto,
      `${nombre}: ${plural(control.enTexto.length, 'dato salió de un texto', 'datos salieron de un texto')}: ${control.enTexto.slice(0, 10).map(x => `${x[0]}!${x[1]}`).join(', ')}.`);
  }
  if (control.distintas.length) {
    aviso('distintas', 'La planilla estándar no dice lo mismo que la del cliente', 'Corregí la estándar y volvé a subirla.', ['Hoja', 'Celda', 'Fila de la estándar', 'Dice la estándar', 'Dice el cliente'], control.distintas,
      `${nombre}: ${plural(control.distintas.length, 'dato no es', 'datos no son')} el de la celda que cita: ${control.distintas.slice(0, 10).map(x => `${x[0]}!${x[1]}`).join(', ')}.`);
  }
  if (control.otraPersona.length) {
    aviso('otra-persona', 'La celda que cita es de otro legajo', 'Fijate de quién es la novedad y corregí la estándar.', ['Fila de la estándar', 'Legajo', 'Hoja', 'Celda', 'Legajo de esa fila'], control.otraPersona,
      `${nombre}: ${plural(control.otraPersona.length, 'novedad cita', 'novedades citan')} la celda de otro legajo: ${control.otraPersona.slice(0, 10).map(x => `${x[2]}!${x[3]}`).join(', ')}.`);
  }
  if (control.sinPasar.length) {
    aviso('sin-pasar', 'Novedades del cliente que no están en la planilla estándar', 'Agregalas a la estándar y volvé a subirla.', ['Hoja', 'Celda', 'Dice el cliente'], control.sinPasar,
      `${nombre}: ${plural(control.sinPasar.length, 'dato de la planilla del cliente no está', 'datos de la planilla del cliente no están')} en la estándar: ${control.sinPasar.slice(0, 10).map(x => `${x[0]}!${x[1]}`).join(', ')}.`);
  }
  if (control.sinPersona.length) {
    aviso('sin-persona', 'Números sin persona en una columna de novedades', 'Fijate de quién son o anotalos en Control de origen.', ['Hoja', 'Celda', 'Dice el cliente'], control.sinPersona,
      `${nombre}: ${plural(control.sinPersona.length, 'número no tiene', 'números no tienen')} persona en su fila: ${control.sinPersona.slice(0, 10).map(x => `${x[0]}!${x[1]}`).join(', ')}.`);
  }
  if (control.repetidas.length) {
    aviso('repetidas', 'Novedades repetidas en la planilla estándar', 'Confirmá si van dos veces.', ['Legajo', 'Novedad', 'Dato', 'Sale de', 'Y de'], control.repetidas,
      `${nombre}: ${plural(control.repetidas.length, 'novedad está', 'novedades están')} dos veces, igual en todo: ${control.repetidas.slice(0, 10).map(x => x[4]).join(', ')}.`);
  }
  if (control.nombres.length) {
    aviso('nombres', 'Un legajo con dos nombres distintos', 'Fijate de quién es la novedad.', ['Legajo', 'Nombres'], control.nombres,
      `${nombre}: ${plural(control.nombres.length, 'legajo figura', 'legajos figuran')} con dos personas: ${control.nombres.slice(0, 10).map(x => x[0]).join(', ')}.`);
  }
  if (control.sinExplicar.length) {
    aviso('sin-explicar', 'Columnas del cliente que la planilla estándar no explica', 'Si traen novedades, agregalas a la estándar.', ['Hoja', 'Columna', 'Datos'], control.sinExplicar,
      `${nombre}: ${plural(control.sinExplicar.length, 'columna con datos no está explicada', 'columnas con datos no están explicadas')} en Control de origen: ${control.sinExplicar.slice(0, 10).map(x => `${x[0]}!${x[1]}`).join(', ')}.`);
  }
  return xs;
}
