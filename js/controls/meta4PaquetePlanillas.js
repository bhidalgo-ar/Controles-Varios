// meta4PaquetePlanillas.js — Controles 10 y 12 (mitad cliente) del paquete de Meta4
//
// La lógica viene de `correr_entregables_v3.py` (carpeta de Migraciones, fuera
// de este repo), reescrita en JS:
//
//   10 Planilla de novedades del cliente contra lo CARGADO en Meta4
//      (`leer_planillas`, `cruzar_planilla`, `c10_planilla`)
//   12 Ausencias de la planilla del cliente contra lo cargado (`c12_planilla`,
//      la mitad cliente del 12; la mitad del paquete vive en otro archivo)
//
// Este archivo NO importa `meta4Paquete.js`: acá viven la lectura de la
// planilla y las cuentas. Cada `calcular…` recibe el paquete ya armado
// (`armarPaquete`), el período, el contexto (código del cliente, notas) y los
// Excel tal como se soltaron, y devuelve el resultado con la misma forma que
// los demás controles del paquete (`filas`, `notas`, `conteos`).
//
// Reglas que no se pueden perder:
//   · La planilla se lee SÓLO con el formato escrito para el cliente en
//     `meta4PlanillasFormatos.js`. Un cliente sin formato, un archivo que no
//     coincide con ninguno o un encabezado corrido no se adivinan: el control
//     dice qué esperaba y qué encontró, y esa planilla no se lee.
//   · Se compara por legajo y concepto: la SUMA de la planilla contra la SUMA
//     de las novedades cargadas (val_incidencia) con vigencia que toca el mes.
//     Una celda que sólo marca la novedad (SI) se compara contra "hay carga".
//   · Lo cargado sin planilla se marca sólo en los conceptos que la planilla
//     cubre; antes de marcarlo se busca en todo el libro una fila que nombre al
//     legajo y al código (un pedido en texto libre): ésas salen "explicadas".
//   · Lo que no se pudo leer (una columna sin concepto con datos, un legajo
//     ilegible, un texto que el formato no contempla, el mes que no coincide)
//     sale como aviso y el control no sale verde: nunca se completa con nada.
//     Lo mismo una hoja con una tabla que el formato no contempla (las que se
//     ignoran a propósito se declaran en `hojas_ignoradas`) y una fila con
//     novedad y sin legajo que no es un total (trae el nombre o el código).
//   · Los criterios (versiones, filas debajo del total, vacaciones, fechas de
//     ausencia, lo que no es ausencia) son parámetros por cliente
//     (`PARAMETROS_PLANILLAS`); el valor de cada cliente que trae el archivo de
//     formatos es la semilla, y lo que el analista cargue en la pantalla gana.
//     El texto de cada semilla dice si la confirmó Guille (05, 06 o 07/12/2026)
//     o si se decidió sin él: sólo las no confirmadas salen "a revisar".
//   · Las ausencias de la planilla (lo que el formato marca como ausencia) se
//     comparan SÓLO en el 12 (criterio `ausencias_en_planilla_novedades` = no,
//     Guille 07/12/2026): el 10 no las cruza ni las cuenta como "cargado sin
//     planilla", y su nota dice cuántas son. Las vacaciones de la planilla
//     cuentan como ausencia y las fechas de una ausencia no se comparan (los dos
//     también del 07/12/2026). Lo que `no_son_ausencia` saca del 12 sigue en el 10.
//   · Columna en dólares (`factor: 'tipo_de_cambio'`): el valor esperado en pesos
//     es dólares × el tipo de cambio escrito en la misma hoja, leído de su celda
//     en cada corrida y con el rótulo verificado. Si no se puede leer, esas
//     columnas no se comparan y sale un aviso: nunca se usa un número fijo.
//   · El legajo de Meta4 puede salir de una tabla del paquete
//     (`equivalencia_legajo.tabla`) en vez de una hoja de la planilla. Si la
//     tabla o la columna no vinieron, la planilla no se lee y se dice qué falta.
//   · Una columna informativa con `en_nota` no se compara ni sale como aviso: la
//     nota del 10 dice cuántos legajos traen dato y por qué no se compara.
//   · Legajo con baja en Meta4 ANTES del inicio del período (criterio de Guille
//     del 05/12/2026, para todos los clientes y cualquier fila): su novedad de
//     la planilla que no está cargada se controla igual y sale "explicada", con
//     el texto "no aplica a esta liquidación: el legajo es baja del …". Si hay
//     algo cargado con otro valor sigue para revisar y el texto dice la baja.
//     Un legajo activo, o con baja dentro del mes, sigue para revisar.
//   · Planilla de una sola persona (`celda_legajo`): el legajo está escrito una
//     vez en una celda fija; la tabla termina en la primera fila sin código y
//     sin valor, y la hoja no dice nada de los demás legajos (no hace que se
//     marque "cargado sin planilla" en ellos).

import { fechaPaquete, numPaquete } from '../parsers/meta4PaqueteParser.js';
import { formatAmount as fmtNum } from '../utils/currency.js';
import { legajosDeFilas } from './consolidate.js';
import { sinArchivos } from '../utils/rotulos.js';
import { FORMATOS_PLANILLAS } from './meta4PlanillasFormatos.js';
import { leerLibro } from '../utils/leerExcel.js';
import { NOMBRE_ESTANDAR, esEstandar, leerEstandar, contraElOriginal, avisosDeEstandar } from './planillaEstandar.js';
import { CAMPOS_FICHA } from './datosDelLegajo.js';
import { campoDe, leerCambio, contraLaFicha, cambiosDeFicha } from './cambiosDeFicha.js';
import { NoReconozco, plural, r4, exacto, sinCeros, esFecha, pad2, ymd, texto, normTxt, vacia, corto, textoMayus, lista, sinExtension, col, letra,
  claveLegajo, numero, numeroO0, codigo, fechaCelda, mesDeTexto, mesTxt, OPCIONES_LECTURA, grilla, base1904De, cel, hojasDe, celdaRef,
} from './planillaCeldas.js';
export { mesDeTexto };

/** Dos valores que tienen que ser iguales (un centavo). */
const TOL = 0.01;
const ID_10 = 'm4p_planilla_novedades';
const ID_12 = 'm4p_planilla_ausencias';

// ── Qué necesita cada control ────────────────────────────────────────────────

const OPCIONALES = [
  { tabla: 'fases_alta', falta: p => !p.tablas.fases_alta,
    sinElla: 'no puede saber si un legajo de la planilla ya era baja antes del mes: su novedad sin cargar sale para revisar, sin el aviso de que no aplica a esta liquidación' },
];

/** De dónde sale qué legajos existen, y la equivalencia de los que la planilla trae con otro número. */
const TAMBIEN_LEE = ['empleados', 'hist_empresas', 'hist_empresas_base', 'legajo_sap'];
/** La ficha de cada legajo: para los cambios de puesto, categoría y convenio que pide la planilla estándar (D-241). */
const FICHA = CAMPOS_FICHA.flatMap(c => [c.historia, c.catalogo]);

/** Mismo formato que `NECESIDADES` (meta4Paquete.js). No miran el acumulado: `meses` es 0. */
export const NECESIDADES_PLANILLAS = {
  [ID_10]: {
    tablas: ['conceptos', 'val_incidencia'], meses: 0, anclas: [], tambienLee: [...TAMBIEN_LEE, ...FICHA],
    opcionales: [
      ...OPCIONALES,
      { tabla: 'val_fase_alta', falta: p => !p.tablas.val_fase_alta, sinElla: 'no se comparan los sueldos de la planilla estándar' },
      { tabla: 'i_acumulado', falta: p => !p.tablas.i_acumulado, sinElla: 'no se comparan los retroactivos de la planilla estándar' },
    ],
    pide: [], archivos: ['planilla'],
  },
  [ID_12]: {
    tablas: ['conceptos', 'val_incidencia'], meses: 0, anclas: [], tambienLee: TAMBIEN_LEE,
    opcionales: [
      ...OPCIONALES,
      { tabla: 'ausentismos', falta: p => !p.tablas.ausentismos,
        sinElla: 'las fechas de una ausencia de la planilla se comparan sólo contra la vigencia de la novedad cargada, no contra la tabla de ausentismos' },
    ],
    pide: [], archivos: ['planilla'],
  },
};

/** El archivo del período que estos controles piden además del paquete. */
export const ARCHIVOS_PLANILLAS = {
  planilla: {
    label: 'Planilla de novedades del cliente',
    ayuda: 'Los Excel de novedades que envió el cliente para el mes, sin modificar. Si hay una versión 1 y una versión 2, las dos. '
      + 'Se leen con el formato configurado para el cliente: si una planilla no coincide, no se lee y se avisa. '
      + 'Si armaste la planilla estándar, subila junto con la del cliente: el control compara la estándar y comprueba que diga lo mismo.',
    extensiones: ['.xlsx', '.xlsm', '.xls'],
    varios: true,
  },
};

export const TITULOS_PLANILLAS = {
  [ID_10]: 'Planilla de novedades del cliente contra lo cargado',
  [ID_12]: 'Ausencias de la planilla del cliente contra lo cargado',
};

// ── Parámetros por cliente ───────────────────────────────────────────────────

/** El texto que acompaña a un criterio o a una cuenta en el archivo de formatos dice si Guille lo confirmó. */
const confirmado = (txt) => /confirmado por guille/i.test(String(txt ?? ''));
/** La fecha de la confirmación sale del mismo texto ("Confirmado por Guille el 07/12"); sin fecha escrita, la de las primeras respuestas. */
function comoSeDecidio(txt) {
  if (!confirmado(txt)) return 'decidido sin Guille, a revisar';
  const m = String(txt).match(/confirmado por guille el (\d{1,2}\/\d{1,2})(?:\/(\d{4}))?/i);
  return `confirmado por Guille el ${m ? `${m[1]}/${m[2] || '2026'}` : '05/12/2026'}`;
}

/**
 * Misma forma que las entradas de `PARAM_DEFS` (meta4Parametros.js). `criterio`
 * es el nombre que tiene en el archivo de formatos (y en el json del script).
 * Dos tipos nuevos: 'opcion' (uno de `opciones`) y 'conceptos' (lista de
 * números de concepto).
 */
export const PARAMETROS_PLANILLAS = {
  planilla_versiones: {
    // La versión 2 reemplaza a la 1 en FINADIET: confirmado por Guille el 05/12/2026. Que en los demás se sumen se decidió sin Guille ese día: a revisar.
    default: 'se_suman', tipo: 'opcion', opciones: ['se_suman', 'la_ultima_reemplaza'], criterio: 'versiones',
    controles: [ID_10, ID_12], aRevisar: true,
    label: 'La última planilla reemplaza a la anterior',
    ayuda: 'Si la misma novedad (legajo, concepto y mes) figura en dos planillas, vale la de la última versión según el nombre del archivo: V2 reemplaza a V1. Sin tildar, se suman.',
  },
  planilla_leer_debajo_del_total: {
    // Confirmado por Guille el 05/12/2026.
    default: true, tipo: 'bool', criterio: 'leer_debajo_del_total', controles: [ID_10, ID_12], aRevisar: false,
    label: 'Incluir los legajos debajo del total',
    ayuda: 'Controla también las filas con legajo que figuran debajo del total de la planilla, y lo indica en el resultado. Si el legajo ya era baja antes del mes, sale como «no aplica a esta liquidación». Sin tildar, no se leen y la nota del control las enumera.',
  },
  planilla_ausencias_incluyen_vacaciones: {
    // Confirmado por Guille el 07/12/2026.
    default: true, tipo: 'bool', criterio: 'ausencias_incluyen_vacaciones', controles: [ID_10, ID_12], aRevisar: false,
    label: 'Controlar las vacaciones como ausencia',
    ayuda: 'Las vacaciones de la planilla se controlan en Ausencias de la planilla. Sin tildar, se controlan en Planilla de novedades. No modifica el control de Ausentismo.',
  },
  planilla_comparar_fechas_ausencia: {
    // Confirmado por Guille el 07/12/2026: lo importante es la cantidad.
    default: false, tipo: 'bool', criterio: 'comparar_fechas_ausencia', controles: [ID_12], aRevisar: false,
    label: 'Comparar las fechas de las ausencias',
    ayuda: 'Compara el desde y el hasta de la planilla con la novedad cargada y con la tabla de ausentismos. Sin tildar, compara sólo la cantidad y las fechas quedan en la nota.',
  },
  planilla_no_son_ausencia: {
    // COPETRO, en su formato: confirmado por Guille el 07/12/2026.
    default: [], tipo: 'conceptos', criterio: 'no_son_ausencia', controles: [ID_10, ID_12], aRevisar: false,
    label: 'Conceptos de la planilla que no son ausencia',
    ayuda: 'Conceptos que la planilla informa entre las ausencias y no lo son. Se controlan en Planilla de novedades. Números de concepto separados por coma.',
  },
  planilla_ausencias_en_planilla_novedades: {
    // Confirmado por Guille el 07/12/2026.
    default: false, tipo: 'bool', criterio: 'ausencias_en_planilla_novedades', controles: [ID_10, ID_12], aRevisar: false,
    label: 'Controlar las ausencias también en novedades',
    ayuda: 'Las ausencias de la planilla se comparan en los dos controles, y una misma diferencia figura dos veces. Sin tildar, se comparan sólo en Ausencias de la planilla.',
  },
};

const PARAM_DE_CRITERIO = Object.fromEntries(Object.entries(PARAMETROS_PLANILLAS).map(([k, d]) => [d.criterio, k]));
const CRITERIOS_DEFAULT = Object.fromEntries(Object.values(PARAMETROS_PLANILLAS).map(d => [d.criterio, d.default]));
/** Los que se leen del cliente y no de cada formato (como el script). */
const CRITERIOS_SOLO_CLIENTE = new Set(['ausencias_incluyen_vacaciones', 'comparar_fechas_ausencia', 'ausencias_en_planilla_novedades']);

/** ¿El valor de un criterio tiene la forma que se espera? */
export function criterioValido(criterio, valor) {
  const def = PARAMETROS_PLANILLAS[PARAM_DE_CRITERIO[criterio]];
  if (!def) return false;
  if (def.tipo === 'opcion') return def.opciones.includes(valor);
  if (def.tipo === 'conceptos') return Array.isArray(valor) && valor.every(x => Number.isInteger(x) && x > 0);
  return typeof valor === 'boolean';
}

const iguales = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Revisa un bloque `criterios` del archivo de formatos (`_criterios_de`): un nombre o un valor desconocido frena, no se ignora. */
function criteriosDe(donde, crudo) {
  if (crudo === null || crudo === undefined) return {};
  if (typeof crudo !== 'object' || Array.isArray(crudo)) throw new Error(`el archivo de formatos de planilla tiene mal escritos los criterios de ${donde}`);
  const out = {};
  for (const [k, v] of Object.entries(crudo)) {
    if (k.startsWith('_')) continue;
    if (!(k in CRITERIOS_DEFAULT)) throw new Error(`el archivo de formatos de planilla trae un criterio que no se conoce ("${k}", en ${donde}); los que hay son: ${Object.keys(CRITERIOS_DEFAULT).sort().join(', ')}`);
    if (!criterioValido(k, v)) throw new Error(`el archivo de formatos de planilla trae el criterio "${k}" de ${donde} con un valor que no vale (${JSON.stringify(v)})`);
    out[k] = v;
  }
  return out;
}

const normCliente = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
/** Clientes que tienen formato de planilla cargado. */
export function clientesConFormato() {
  return Object.keys(FORMATOS_PLANILLAS).filter(k => !k.startsWith('_') && k !== 'criterios_generales' && FORMATOS_PLANILLAS[k]?.formatos?.length).sort();
}

/**
 * Los criterios que valen para un cliente: los generales, encima lo que el
 * archivo de formatos trae para el cliente y para cada formato (la semilla), y
 * encima de todo lo que el analista cargó como parámetro (`explicitos`, por
 * nombre de criterio). Un cliente sin formato lleva `error`, y los criterios
 * generales: con ésos se lee la planilla estándar, que no necesita formato.
 *
 * @returns {{ error: string|null, cliente: string|null, formatos: object[], valor: Function, detalle: Function }}
 */
export function resolverCriterios(clientCode, explicitos = {}) {
  const clave = clientesConFormato().find(k => normCliente(k) === normCliente(clientCode)) || null;
  const sinFormato = clave ? null : `este cliente no tiene formato de planilla cargado${clientCode ? ` (${clientCode})` : ''}; hay formatos para: ${clientesConFormato().join(', ') || 'ninguno'}. `
      + '[FALTA: el formato de la planilla de novedades del cliente]';
  const bloque = FORMATOS_PLANILLAS[clave] || { formatos: [] };
  let generales, delCliente;
  const porFormato = new Map();
  try {
    generales = { ...CRITERIOS_DEFAULT, ...criteriosDe('los criterios generales', FORMATOS_PLANILLAS.criterios_generales) };
    delCliente = criteriosDe(clave, bloque.criterios);
    for (const f of bloque.formatos) porFormato.set(f, criteriosDe(`el formato "${f.nombre}" de ${clave}`, f.criterios));
  } catch (e) {
    return { error: e.message, cliente: clave, formatos: [] };
  }
  /** De dónde sale el valor de un criterio para un formato (o para el cliente, sin formato). */
  const detalle = (criterio, formato = null) => {
    if (criterio in explicitos) return { valor: explicitos[criterio], origen: 'cliente', motivo: null, semilla: false, aRevisar: false };
    const propio = formato && !CRITERIOS_SOLO_CLIENTE.has(criterio) ? porFormato.get(formato) : null;
    if (propio && criterio in propio) {
      const motivo = String(formato.criterios[`_${criterio}`] || '');
      return { valor: propio[criterio], semilla: true, aRevisar: !confirmado(motivo), motivo,
        origen: `las planillas "${formato.nombre}" de ${clave}, valor que trae el formato (${comoSeDecidio(motivo)})` };
    }
    if (criterio in delCliente) {
      const motivo = String(bloque.criterios[`_${criterio}`] || '');
      return { valor: delCliente[criterio], semilla: true, aRevisar: !confirmado(motivo), motivo,
        origen: `las planillas de ${clave}, valor que trae el formato (${comoSeDecidio(motivo)})` };
    }
    return { valor: generales[criterio], origen: '', motivo: '', semilla: false, aRevisar: false };
  };
  return { error: sinFormato, cliente: clave, formatos: bloque.formatos, detalle, valor: (criterio, formato = null) => detalle(criterio, formato).valor };
}

/** Los textos que el formato espera encontrar. 'C' es la columna C de la fila de encabezados; 'O12' es esa celda. */
function validarEncabezados(g, hd, hoja) {
  for (const [ref, patron] of Object.entries(hd.encabezados || {})) {
    const m = ref.trim().match(/^([A-Za-z]+)(\d*)$/);
    if (!m) throw new NoReconozco(`el formato nombra "${ref}", que no es una columna ni una celda`);
    const fila = Number(m[2] || hd.fila_encabezados);
    const v = cel(g, fila, col(m[1]));
    if (!new RegExp(patron).test(normTxt(v))) {
      throw new NoReconozco(`en la celda ${m[1].toUpperCase()}${fila} de la hoja "${hoja}" se esperaba un texto como "${patron}" y se encontró ${vacia(v) ? 'la celda vacía' : `"${corto(v)}"`}`);
    }
  }
}

/** El mes que la planilla dice de sí misma, leído de donde el formato dice que está. Devuelve { de, leido, meses }. */
function mesPlanilla(decl, archivo, hoja, g) {
  const donde = String(decl.donde || '');
  if (donde === 'nombre_archivo') return { de: 'el nombre del archivo', leido: archivo, meses: mesDeTexto(sinExtension(archivo)) };
  if (hoja === null) throw new NoReconozco(`el formato dice que el mes está en "${donde}", y eso va dentro de una hoja`);
  if (donde === 'nombre_hoja') return { de: 'el nombre de la hoja', leido: hoja, meses: mesDeTexto(hoja) };
  if (donde === 'celda') {
    const m = celdaRef(decl.celda);
    if (!m) throw new NoReconozco(`el formato no dice en qué celda de la hoja "${hoja}" está el mes`);
    const v = cel(g, +m[2], col(m[1]));
    const de = `la celda ${m[0].toUpperCase()} de la hoja "${hoja}"`;
    if (decl.patron) {
      // el rótulo que tiene que estar al lado (o en la misma celda) para saber que la celda sigue siendo el mes
      const r = celdaRef(decl.rotulo || m[0]);
      const rot = r ? cel(g, +r[2], col(r[1])) : null;
      if (!new RegExp(decl.patron).test(normTxt(rot))) return { de, leido: vacia(v) ? '' : corto(v), meses: [] };
    }
    if (vacia(v)) return { de, leido: '', meses: [] };
    return { de, leido: esFecha(v) ? ymd(v) : corto(v, 60), meses: mesDeTexto(v) };
  }
  throw new NoReconozco(`el formato dice que el mes está en "${donde}" y sólo vale nombre_hoja, celda o nombre_archivo`);
}

// ── Índice de todo el libro, para encontrar un pedido en texto libre ─────────

/** Los números que hay en una celda: enteros (texto sin ceros a la izquierda) e importes. */
function numerosDeCelda(v) {
  if (v === null || v === undefined || typeof v === 'boolean' || v instanceof Date) return [[], []];
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) return [[], []];
    const d = r4(v);
    return [Number.isInteger(d) ? [String(Math.abs(d))] : [], [Math.abs(d)]];
  }
  const ents = [], imps = [];
  for (const m of String(v).matchAll(/\d+(?:[.,]\d+)*/g)) {
    const t = m[0];
    if (/^\d+$/.test(t)) {
      ents.push(sinCeros(t));
      if (t.length <= 15) imps.push(Number(t));
    } else if (/^(\d{1,3}(\.\d{3})+(,\d+)?|\d+,\d+)$/.test(t)) imps.push(Number(t.replace(/\./g, '').replace(',', '.')));   // 1.234.567,89
    else if (/^(\d{1,3}(,\d{3})+(\.\d+)?|\d+\.\d+)$/.test(t)) imps.push(Number(t.replace(/,/g, '')));                       // 1,234,567.89
  }
  return [ents, imps];
}

/**
 * Suma al índice las filas de una hoja: por cada número entero, en qué filas
 * está. `noIndexar` son las celdas que ya se leyeron como valor de una novedad
 * (un valor que justo vale lo mismo que un código de concepto no es un pedido).
 */
function indexarLibro(indice, archivo, hoja, g, noIndexar) {
  g.forEach((fila, i) => {
    const ents = new Map(), imps = [];
    fila.forEach((v, k) => {
      if (v === null || noIndexar?.has(`${i + 1},${k + 1}`)) return;
      const [e, im] = numerosDeCelda(v);
      for (const t of e) ents.set(t, (ents.get(t) || 0) + 1);
      imps.push(...im);
    });
    if (!ents.size) return;
    const reg = { archivo, hoja, fila: i + 1, ents, imps };
    indice.filas.push(reg);
    for (const t of ents.keys()) {
      if (!indice.porNumero.has(t)) indice.porNumero.set(t, new Set());
      indice.porNumero.get(t).add(reg);
    }
  });
}

/** Filas de cualquier hoja de las planillas leídas que nombran al legajo y al código del concepto. */
function buscarEnLibro(plan, legajo, idc, importes) {
  const kl = sinCeros(legajo), kc = String(idc);
  const a = plan.indice.porNumero.get(kl), b = plan.indice.porNumero.get(kc);
  if (!a || !b) return [];
  const out = [];
  for (const reg of a) {
    if (!b.has(reg)) continue;
    if (kl === kc && reg.ents.get(kl) < 2) continue;      // un solo número no puede ser el legajo y el código a la vez
    const mismo = reg.imps.some(i => importes.some(x => x && Math.abs(i - Math.abs(x)) <= TOL));
    out.push({ archivo: reg.archivo, hoja: reg.hoja, fila: reg.fila, mismo });
  }
  return out.sort((x, y) => x.archivo.localeCompare(y.archivo) || x.hoja.localeCompare(y.hoja) || x.fila - y.fila);
}

/** '13/12' o '0.125' del formato → [numerador, denominador]. null si la columna no lleva cuenta. */
function factorDe(txt) {
  if (txt === null || txt === undefined || txt === '') return null;
  const [a, z] = String(txt).split('/');
  const f = [Number(a.trim()), Number((z || '').trim() || '1')];
  if (!Number.isFinite(f[0]) || !Number.isFinite(f[1]) || !f[1]) throw new NoReconozco(`el formato trae una cuenta que no se entiende: "${txt}"`);
  return f;
}

/** Tipo de cambio para leer: 1.570 o 1.570,25 (sin ceros de más). */
function tcTxt(n) {
  const [ent, dec = ''] = n.toFixed(4).split('.');
  const d = dec.replace(/0+$/, '');
  return ent.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (d ? `,${d}` : '');
}

/** 'J16' del formato → { fila, c, ref }. Frena si no es una celda. */
function celdaDe(ref, hoja, para) {
  const m = celdaRef(ref);
  if (!m) throw new NoReconozco(`el formato de la hoja "${hoja}" necesita una celda como "J16" para ${para}`);
  return { fila: +m[2], c: col(m[1]), ref: m[0].toUpperCase() };
}

/**
 * Tipo de cambio escrito en la misma hoja (`tipo_de_cambio` del formato: la
 * celda donde está y, para comprobar que no se movió, la celda del rótulo que lo
 * acompaña y cómo tiene que decir). `null` si la hoja no lo declara. Si el
 * rótulo no es el esperado o la celda no trae un número mayor que cero, `valor`
 * queda en `null` y `motivo` dice qué se encontró: no se adivina ni se usa un
 * número fijo.
 */
function tipoDeCambio(g, hd, hoja) {
  const decl = hd.tipo_de_cambio;
  if (!decl) return null;
  const { fila, c, ref } = celdaDe(decl.celda, hoja, 'el tipo de cambio');
  const out = { valor: null, txt: '', donde: `${hoja.trim()}!${ref}`, motivo: '', columnas: [], celdas: 0 };
  if (decl.rotulo) {
    const r = celdaDe(decl.rotulo, hoja, 'el rótulo del tipo de cambio');
    const vr = cel(g, r.fila, r.c);
    if (!new RegExp(decl.patron || '.').test(normTxt(vr))) {
      out.motivo = `la celda ${r.ref}, que acompaña al tipo de cambio y tenía que decir algo como "${decl.patron || ''}", ${vacia(vr) ? 'está vacía' : `dice "${corto(vr)}"`}`;
      return out;
    }
  }
  const v = cel(g, fila, c);
  const n = typeof v === 'number' ? (Number.isFinite(v) ? v : null) : numero(v);
  if (n === null || n <= 0) {
    out.motivo = `la celda ${ref} ${vacia(v) ? 'está vacía' : `dice "${corto(v)}" y no es un número mayor que cero`}`;
    return out;
  }
  out.valor = n;
  out.txt = tcTxt(n);
  return out;
}

/**
 * Tabla número de empleado del cliente → legajo de Meta4, leída de una tabla
 * del paquete (el formato dice qué tabla y qué columnas). Si la tabla o la
 * columna no vinieron, no se adivina: se avisa qué falta.
 */
function equivalenciaTabla(tablas, eq) {
  const nombre = String(eq.tabla), ck = String(eq.col_clave), cl = String(eq.col_legajo);
  const origenM4 = eq.origen_meta4 ? ` (en Meta4: ${eq.origen_meta4})` : '';
  const filas = tablas?.[nombre];
  if (!Array.isArray(filas)) {
    throw new NoReconozco(`[FALTA: la tabla ${nombre}.csv en el paquete, con la columna ${ck}${origenM4}: de ahí sale el legajo de Meta4 de cada número de empleado del cliente]`);
  }
  const columnas = new Map();                          // nombre en mayúsculas → como vino en el paquete
  for (const r of filas) for (const k of Object.keys(r)) if (!columnas.has(k.toUpperCase())) columnas.set(k.toUpperCase(), k);
  const faltan = [ck, cl].filter(x => !columnas.has(x.toUpperCase()));
  if (faltan.length) {
    throw new NoReconozco(`[FALTA: la columna ${faltan.join(' y ')} en ${nombre}.csv del paquete${origenM4}: de ahí sale el legajo de Meta4 de cada número de empleado del cliente; `
      + `la tabla que vino en el paquete tiene ${plural(filas.length, 'fila', 'filas')} y no trae esa columna]`);
  }
  const kk = columnas.get(ck.toUpperCase()), kl = columnas.get(cl.toUpperCase());
  const mapa = new Map(), choques = new Set();
  for (const r of filas) {
    const k = claveLegajo(String(r[kk] ?? '').trim()), l = claveLegajo(String(r[kl] ?? '').trim());
    if (k === null || l === null) continue;
    if (mapa.has(k) && mapa.get(k) !== l) choques.add(k);
    mapa.set(k, l);
  }
  if (!mapa.size) {
    throw new NoReconozco(`la tabla ${nombre}.csv del paquete trae la columna ${ck}${origenM4} pero vacía en sus ${plural(filas.length, 'fila', 'filas')}: no hay ninguna equivalencia número de empleado → legajo`);
  }
  return { mapa, choques, donde: `tabla ${nombre}.csv del paquete de Meta4 (columna ${ck} → ${cl})` };
}

/** Tabla número de empleado del cliente → legajo de Meta4, leída de la misma planilla. */
function equivalencia(wb, eq) {
  const hs = hojasDe(wb, eq.hoja);
  if (hs.length !== 1) throw new NoReconozco(`no se encuentra la hoja de la equivalencia de legajos (se esperaba una hoja como "${eq.hoja}")`);
  const g = grilla(wb.Sheets[hs[0]], base1904De(wb)), ck = col(eq.col_clave), cl = col(eq.col_legajo);
  const mapa = new Map(), choques = new Set();
  for (let fila = Number(eq.fila_desde ?? 2); fila <= g.length; fila++) {
    const k = claveLegajo(cel(g, fila, ck)), l = claveLegajo(cel(g, fila, cl));
    if (k === null || l === null) continue;
    if (mapa.has(k) && mapa.get(k) !== l) choques.add(k);
    mapa.set(k, l);
  }
  if (!mapa.size) throw new NoReconozco(`la hoja "${hs[0]}" no tiene ninguna equivalencia número de empleado → legajo en las columnas ${eq.col_clave} y ${eq.col_legajo}`);
  return { mapa, choques, donde: `hoja "${hs[0]}"` };
}

const nuevaLectura = () => ({
  filas: [], fechas: [], cubiertos: new Set(), cubiertosAus: new Set(), debajo: [], debajoNo: [], cuentas: [],
  st: { filas: 0, totales: 0, encabezadosRepetidos: 0 }, sinLegajo: [], sinLegajoNovedad: [], ilegibles: [], leidas: new Set(),
  raros: new Map(), sinEquiv: new Map(), sinConcepto: [], debajoTabla: [], unaPersona: null, tc: null, informativasNota: [],
});
const sumarRaro = (raros, k, fila) => { if (!raros.has(k)) raros.set(k, []); raros.get(k).push(fila); };

/** Lo que dice la columna del nombre en una fila que no es de una persona. */
const NO_ES_PERSONA_RE = /\b(sub ?)?total(es)?\b|\bsuma\b|\bcontrol\b|\bdiferencia\b|\bpromedio\b|\bcantidad\b/;

/**
 * Hoja ANCHA: una fila por empleado y una columna por concepto. El código de
 * cada columna sale de la fila de códigos de la planilla o, si la planilla no
 * trae códigos, del mapeo escrito en el formato. `leerDebajo`: si las filas con
 * legajo debajo del último total se leen (marcadas) o se saltean (y se dicen).
 */
function leerAncho(g, hd, hoja, eq, leerDebajo) {
  const fe = Number(hd.fila_encabezados), cl = col(hd.col_legajo);
  const ancho = g.reduce((m, r) => Math.max(m, r.length), 0);
  let c1 = 1, c2 = ancho;
  if (hd.rango_columnas) { const [a, z] = String(hd.rango_columnas).split(':'); c1 = col(a); c2 = col(z); }
  const conceptos = new Map();                         // columna → { idc, factor, factorTxt }
  if (hd.fila_codigos) {
    for (let c = c1; c <= c2; c++) {
      const n = codigo(cel(g, Number(hd.fila_codigos), c));
      if (n !== null && c !== cl) conceptos.set(c, { idc: n, factor: null, factorTxt: '' });
    }
  }
  const titulo = (c) => texto(cel(g, fe, c)).replace(/\s+/g, ' ').trim();
  const tc = tipoDeCambio(g, hd, hoja);                // null si la hoja no declara un tipo de cambio
  const colsTc = new Set();                            // columnas en dólares (se convierten con el tipo de cambio)
  for (const [lt, m] of Object.entries(hd.columnas || {})) {
    const c = col(lt), v = cel(g, fe, c);
    if (m.encabezado && !new RegExp(m.encabezado).test(normTxt(v))) {
      throw new NoReconozco(`la columna ${lt.toUpperCase()} de la hoja "${hoja}" tenía que ser "${m.encabezado}" (concepto ${m.concepto}) y dice ${vacia(v) ? 'nada' : `"${corto(v)}"`}`);
    }
    if (!Number.isInteger(Number(m.concepto))) throw new NoReconozco(`el formato no dice qué concepto es la columna ${lt.toUpperCase()} de la hoja "${hoja}"`);
    if (m.factor === 'tipo_de_cambio') {
      // columna en dólares: lo cargado en pesos es lo de la planilla por el tipo de cambio escrito en la misma hoja
      if (tc === null) throw new NoReconozco(`el formato pide convertir la columna ${lt.toUpperCase()} de la hoja "${hoja}" con el tipo de cambio y no dice en qué celda de la hoja está`);
      tc.columnas.push({ letra: lt.toUpperCase(), titulo: titulo(c), concepto: Number(m.concepto) });
      colsTc.add(c);
      if (tc.valor !== null) conceptos.set(c, { idc: Number(m.concepto), factor: [tc.valor, 1], factorTxt: `el tipo de cambio ${tc.txt} (${tc.donde})`, confirmada: false });
      continue;                                        // sin tipo de cambio la columna no se compara: sale un aviso
    }
    conceptos.set(c, { idc: Number(m.concepto), factor: factorDe(m.factor), factorTxt: String(m.factor || ''), confirmada: confirmado(m._factor) });
  }
  if (!conceptos.size) throw new NoReconozco(`la hoja "${hoja}" no tiene ninguna columna con código de concepto de Meta4`);
  const cols = [...conceptos.keys()].sort((a, b) => a - b);
  const informativas = new Set(Object.keys(hd.columnas_informativas || {}).map(col));
  // Columnas en dólares que quedaron sin comparar porque no se pudo leer el tipo
  // de cambio: no salen además como "columna sin concepto"; el aviso del tipo de
  // cambio las nombra y dice cuántas celdas con dato tienen.
  const sinTc = [...colsTc].filter(c => !conceptos.has(c));
  for (const c of sinTc) informativas.add(c);
  // Columna informativa escrita con `en_nota`: no se compara, pero la nota del
  // control dice cuántos legajos traen dato.
  const enNota = new Map();                            // columna → { titulo, txt, legajos con dato }
  for (const [lt, m] of Object.entries(hd.columnas_informativas || {})) {
    if (!m || typeof m !== 'object') continue;
    const c = col(lt), v = cel(g, fe, c);
    if (m.encabezado && !new RegExp(m.encabezado).test(normTxt(v))) {
      throw new NoReconozco(`la columna ${lt.toUpperCase()} de la hoja "${hoja}" tenía que ser "${m.encabezado}" (columna informativa) y dice ${vacia(v) ? 'nada' : `"${corto(v)}"`}`);
    }
    if (m.en_nota) enNota.set(c, { titulo: titulo(c), txt: String(m.en_nota), legajos: new Set() });
  }
  const ausencia = new Set((hd.columnas_ausencia || []).map(col));
  const textos = new Map(Object.entries(hd.valores_texto || {}).map(([k, v]) => [String(k).trim().toUpperCase(), v]));
  const noDatos = (hd.filas_no_datos || []).map(x => [col(x.columna), new RegExp(x.patron, 'i')]);
  const unidades = new Map(Object.entries(hd.unidades || {}).map(([k, v]) => [col(k), v]));
  const sinConcepto = new Map();                       // columna con título y sin concepto → [título, celdas con dato]
  const sinTitulo = new Map();                         // columna sin título y sin concepto → celdas con número
  const mudas = [];
  for (let c = c1; c <= c2; c++) {
    if (c === cl || conceptos.has(c) || informativas.has(c)) continue;
    if (!vacia(cel(g, fe, c))) sinConcepto.set(c, [texto(cel(g, fe, c)).replace(/\s+/g, ' ').trim(), 0]);
    else mudas.push(c);
  }
  const tituloLegajo = normTxt(cel(g, fe, cl));
  const d = nuevaLectura();
  for (const x of conceptos.values()) d.cubiertos.add(x.idc);
  const primera = Number(hd.fila_datos ?? fe + 1);
  const conNumeroEn = (fila) => cols.some(c => numeroO0(cel(g, fila, c)) !== 0);
  const conMarcaEn = (fila) => cols.some(c => textos.get(textoMayus(cel(g, fila, c))) === 'marca');
  // Columna del nombre (declarada en el formato): una fila sin legajo y con un nombre es una novedad de alguien, no un total.
  const colsNombre = Object.entries(hd.columnas_informativas || {}).filter(([, m]) => /^nombre/i.test(typeof m === 'string' ? m : m?.que_es ?? '')).map(([lt]) => col(lt));
  const nombraPersona = (fila) => colsNombre.some(c => {
    const t = normTxt(cel(g, fila, c));
    return /[a-z]{2}/.test(t) && !NO_ES_PERSONA_RE.test(t) && t !== normTxt(cel(g, fe, c));
  });
  const sinLegajoConNovedad = (fila) => vacia(cel(g, fila, cl)) && nombraPersona(fila) && (conNumeroEn(fila) || conMarcaEn(fila));
  const esTotalEn = (fila) => noDatos.some(([c, p]) => p.test(textoMayus(cel(g, fila, c)) === '' ? '' : texto(cel(g, fila, c)).trim()));
  // Dónde termina la tabla: la última fila de total (con rótulo, o con números y
  // sin legajo) que tiene empleados arriba. Una fila con legajo más abajo es una
  // "fila debajo del total". Los subtotales del medio no cuentan.
  const totales = [], conLegajo = [];
  for (let fila = primera; fila <= g.length; fila++) {
    const crudo = cel(g, fila, cl);
    if (esTotalEn(fila) || (vacia(crudo) && conNumeroEn(fila) && !sinLegajoConNovedad(fila))) totales.push(fila);
    else if (claveLegajo(crudo) !== null) conLegajo.push(fila);
  }
  const ultimoTotal = totales.length ? Math.max(...totales) : null;
  const corte = ultimoTotal !== null && conLegajo.some(f => f < ultimoTotal) ? ultimoTotal : null;
  const debajo = new Set();
  for (let fila = primera; fila <= g.length; fila++) {
    const crudo = cel(g, fila, cl);
    let leg = claveLegajo(crudo);
    const conNumero = conNumeroEn(fila), esTotal = esTotalEn(fila);
    if (leg !== null && !esTotal && corte !== null && fila > corte && !leerDebajo) {
      if (conNumero || conMarcaEn(fila)) d.debajoNo.push(fila);     // se cuenta si traía alguna novedad
      continue;
    }
    if (leg === null || esTotal) {
      if (esTotal) d.st.totales++;
      else if (!vacia(crudo) && tituloLegajo && normTxt(crudo) === tituloLegajo) d.st.encabezadosRepetidos++;
      else if (!vacia(crudo) && (conNumero || conMarcaEn(fila))) d.ilegibles.push([fila, texto(crudo).trim()]);   // hay novedades y el legajo no se entiende
      else if (sinLegajoConNovedad(fila)) d.sinLegajoNovedad.push(fila);   // el cliente se olvidó el legajo
      else if (conNumero) d.sinLegajo.push(fila);                   // total sin rótulo o nota al pie
      continue;
    }
    d.st.filas++;
    for (let c = c1; c <= c2; c++) if (c !== cl && numero(cel(g, fila, c)) !== null) d.leidas.add(`${fila},${c}`);
    if (eq) {
      if (!eq.has(leg)) { if (conNumero) d.sinEquiv.set(leg, fila); continue; }
      leg = eq.get(leg);
    }
    for (const c of cols) {
      const { idc, factor, factorTxt } = conceptos.get(c);
      const v = cel(g, fila, c);
      if (vacia(v)) continue;
      const n = numero(v);
      let marca = false;
      if (n === null) {
        const que = textos.get(texto(v).trim().toUpperCase());
        if (que === 'nada') continue;
        if (que !== 'marca') { sumarRaro(d.raros, letra(c), fila); continue; }   // texto que el formato no dice cómo leer
        marca = true;
      } else if (n === 0) continue;
      const f = {
        legajo: leg, concepto: idc, valor: marca ? null : (factor ? r4((n * factor[0]) / factor[1]) : n), leido: marca ? null : n,
        texto: marca ? texto(v).trim().toUpperCase() : null, cuenta: factor ? `por ${factorTxt}` : '',
        unidad: unidades.get(c) || hd.unidad || '', fecha: null, desde: null, hasta: null,
        ausencia: ausencia.has(c), hoja, celda: `${letra(c)}${fila}`,
      };
      if (corte !== null && fila > corte) { f.debajoTotal = true; debajo.add(fila); }
      d.filas.push(f);
    }
    const conDato = (c) => { const v = cel(g, fila, c); return !vacia(v) && numero(v) !== 0; };
    for (const [c, x] of sinConcepto) if (conDato(c)) x[1]++;
    for (const [c, x] of enNota) if (conDato(c)) x.legajos.add(leg);
    for (const c of sinTc) if (conDato(c)) tc.celdas++;
    for (const c of mudas) if (numeroO0(cel(g, fila, c)) !== 0) sinTitulo.set(c, (sinTitulo.get(c) || 0) + 1);
  }
  // una columna sin título y sin concepto sólo importa si tiene números en las filas de datos (título null)
  for (const [c, n] of sinTitulo) sinConcepto.set(c, [null, n]);
  d.debajo = [...debajo].sort((a, b) => a - b);
  // las columnas en dólares no van con las cuentas del cliente: tienen su propia nota, con el tipo de cambio usado
  d.cuentas = cols.filter(c => conceptos.get(c).factor && !colsTc.has(c)).map(c => ({
    letra: letra(c), titulo: titulo(c), factor: conceptos.get(c).factorTxt, concepto: conceptos.get(c).idc, confirmada: !!conceptos.get(c).confirmada }));
  d.tc = tc;
  d.informativasNota = [...enNota].sort((a, b) => a[0] - b[0]).map(([c, x]) => ({ letra: letra(c), titulo: x.titulo, txt: x.txt, n: x.legajos.size }));
  for (const c of ausencia) if (conceptos.has(c)) d.cubiertosAus.add(conceptos.get(c).idc);
  d.sinConcepto = [...sinConcepto].sort((a, b) => a[0] - b[0]).map(([c, [t, n]]) => ({ letra: letra(c), titulo: t, n }));
  return d;
}

/**
 * Hoja LARGA: una fila por novedad, con el legajo, el código y el valor cada
 * uno en su columna. Con `concepto_fijo` toda la hoja es de un concepto; con
 * `solo_fechas` las filas no suman: sólo dicen desde y hasta.
 */
function leerLargo(g, hd, hoja, eq) {
  const fe = Number(hd.fila_encabezados);
  const opc = (k) => (hd[k] ? col(hd[k]) : null);
  const cl = opc('col_legajo');
  const cc = opc('col_codigo'), cv = opc('col_valor'), cf = opc('col_fecha'), cd = opc('col_desde'), ch = opc('col_hasta');
  // Planilla de una sola persona: el legajo no está en cada fila, está escrito
  // una vez en una celda (`celda_legajo`). Si esa celda no trae un legajo, la
  // hoja no se lee: no se le adivina a quién pertenece.
  let legFijo = null;
  if (hd.celda_legajo) {
    const m = celdaRef(hd.celda_legajo);
    if (!m || cc === null) throw new NoReconozco(`el formato de la hoja "${hoja}", que trae el legajo en una celda fija, necesita una celda como "D1" y la columna del código del concepto`);
    const ref = m[0].toUpperCase();
    const vLeg = cel(g, +m[2], col(m[1]));
    legFijo = claveLegajo(vLeg);
    if (legFijo === null) throw new NoReconozco(`en la celda ${ref} de la hoja "${hoja}" se esperaba el legajo y se encontró ${vacia(vLeg) ? 'la celda vacía' : `"${corto(vLeg)}"`}`);
    if (eq) {
      if (!eq.has(legFijo)) throw new NoReconozco(`el número de empleado de la celda ${ref} de la hoja "${hoja}" no está en la tabla de equivalencia de legajos`);
      legFijo = eq.get(legFijo);
    }
  } else if (cl === null) {
    throw new NoReconozco(`el formato no dice dónde está el legajo en la hoja "${hoja}" (ni la columna ni una celda fija)`);
  }
  const fijo = hd.concepto_fijo ? Number(hd.concepto_fijo) : null;
  if (cc === null && fijo === null) throw new NoReconozco(`el formato no dice en qué columna de la hoja "${hoja}" está el código del concepto, ni un concepto fijo`);
  const aus = new Set((hd.conceptos_ausencia || []).map(Number));
  const textos = new Map(Object.entries(hd.valores_texto || {}).map(([k, v]) => [String(k).trim().toUpperCase(), v]));
  const d = nuevaLectura();
  if (fijo) d.cubiertos.add(fijo);
  const cat = hd.catalogo;
  if (cat) {                                           // lista de conceptos que trae la misma plantilla, arriba de los datos
    const c = col(cat.col_codigo), ft = Number(cat.fila_titulo);
    if (cat.titulo && !new RegExp(cat.titulo).test(normTxt(cel(g, ft, c)))) {
      const v = cel(g, ft, c);
      throw new NoReconozco(`en la fila ${ft} de la hoja "${hoja}" se esperaba el título de la lista de conceptos ("${cat.titulo}") y se encontró ${vacia(v) ? 'la celda vacía' : `"${corto(v)}"`}`);
    }
    for (let fila = ft + 1; fila < fe; fila++) { const n = codigo(cel(g, fila, c)); if (n !== null) d.cubiertos.add(n); }
  }
  for (let fila = fe + 1; fila <= g.length; fila++) {
    const vCod = cc ? cel(g, fila, cc) : null, vVal = cv ? cel(g, fila, cv) : null;
    let crudo = null, leg = legFijo;
    if (legFijo !== null) {
      // La tabla de la persona termina en la primera fila sin código y sin valor;
      // lo que haya más abajo (la misma tabla repetida en otro orden, notas) no
      // se lee, para no contar dos veces, y se cuenta para la nota.
      if (vacia(vCod) && vacia(vVal)) {
        for (let f = fila + 1; f <= g.length; f++) if ((g[f - 1] || []).some(x => !vacia(x))) d.debajoTabla.push(f);
        break;
      }
    } else {
      crudo = cel(g, fila, cl);
      leg = claveLegajo(crudo);
    }
    if (leg === null) {
      // fila sin legajo: si no tiene código ni valor es una fila en blanco de la plantilla (fórmulas vacías)
      if ((cc && !vacia(vCod) && !vacia(vVal)) || (!cc && numeroO0(vVal) !== 0)) {
        // Con un código de concepto y un valor es una novedad: un total no lleva código.
        if (vacia(crudo)) (cc && codigo(vCod) !== null && numero(vVal) !== 0 ? d.sinLegajoNovedad : d.sinLegajo).push(fila);
        else d.ilegibles.push([fila, texto(crudo).trim()]);
      }
      continue;
    }
    d.st.filas++;
    if (eq && legFijo === null) {
      if (!eq.has(leg)) { d.sinEquiv.set(leg, fila); continue; }
      leg = eq.get(leg);
    }
    let idc = fijo;
    if (cc) {
      idc = codigo(vCod);
      if (idc === null) { sumarRaro(d.raros, letra(cc), fila); continue; }
    }
    if (legFijo === null) d.cubiertos.add(idc);        // la hoja de una sola persona no dice nada de los demás legajos
    const valor = cv ? numero(vVal) : null;
    let txt = null;
    if (cv && valor === null) {
      const que = vacia(vVal) ? undefined : textos.get(texto(vVal).trim().toUpperCase());
      if (que === 'nada') continue;
      if (que !== 'marca') { sumarRaro(d.raros, letra(cv), fila); continue; }   // sin valor, o un texto que el formato no dice cómo leer
      txt = texto(vVal).trim().toUpperCase();
    }
    const x = {
      legajo: leg, concepto: idc, valor, leido: valor, texto: txt, cuenta: '', unidad: hd.unidad || '', fecha: null, desde: null, hasta: null,
      ausencia: !!hd.ausencia || aus.has(idc), hoja, celda: `${letra(cv || cl || cc)}${fila}`,
    };
    let mal = false;
    for (const [campo, c] of [['fecha', cf], ['desde', cd], ['hasta', ch]]) {
      if (!c || vacia(cel(g, fila, c))) continue;
      x[campo] = fechaCelda(cel(g, fila, c));
      if (x[campo] === null) { sumarRaro(d.raros, letra(c), fila); mal = true; }
    }
    if (mal) continue;
    (hd.solo_fechas ? d.fechas : d.filas).push(x);
  }
  d.cubiertosAus = hd.ausencia ? new Set(d.cubiertos) : new Set([...d.cubiertos].filter(i => aus.has(i)));
  d.unaPersona = legFijo;
  return d;
}

const valorTxt = (f) => (f.valor === null ? f.texto : fmtNum(f.leido));

/**
 * Criterio `versiones` = la_ultima_reemplaza: cuando la misma novedad (legajo,
 * concepto y mes de imputación) está en dos planillas del mismo formato, vale
 * la de la más nueva y las filas de la otra salen de la cuenta. Más nueva =
 * número de versión más alto en el nombre del archivo (sin número = 0); a igual
 * número, la que está en una carpeta MODIF. Si empatan no se elige: se suman y
 * sale un aviso. Las filas que sólo dicen desde/hasta no entran en la regla.
 */
function aplicarVersiones(plan, period) {
  const orden = (n) => plan.archivos[n].version * 2 + (plan.archivos[n].modif ? 1 : 0);
  const grupos = new Map();                            // formato → novedad → filas
  for (const f of plan.filas) {
    const a = plan.archivos[f.nArchivo];
    if (a.versiones !== 'la_ultima_reemplaza') continue;
    const k = `${f.legajo}|${f.concepto}|${f.fecha ? f.fecha.slice(0, 7) : period || ''}`;
    if (!grupos.has(a.formato)) grupos.set(a.formato, new Map());
    const m = grupos.get(a.formato);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(f);
  }
  const fuera = new Set(), empates = new Map(), detalle = new Map();
  for (const novedades of grupos.values()) {
    for (const fs of novedades.values()) {
      const archivos = [...new Set(fs.map(f => f.nArchivo))].sort((a, b) => orden(a) - orden(b) || a - b);
      if (archivos.length < 2) continue;
      const mejor = orden(archivos[archivos.length - 1]);
      const valen = archivos.filter(n => orden(n) === mejor);
      if (valen.length > 1) empates.set(valen.join('-'), { valen, n: (empates.get(valen.join('-'))?.n || 0) + 1 });
      const viejas = fs.filter(f => orden(f.nArchivo) !== mejor);
      if (!viejas.length) continue;
      const nuevas = fs.filter(f => orden(f.nArchivo) === mejor);
      const antes = viejas.slice(0, 3).map(f => `${valorTxt(f)} en ${f.archivo}, celda ${f.celda}`).join('; ');
      for (const f of nuevas) f.version = `vale esta planilla, que es la versión más nueva; la anterior decía ${antes} y no se cuenta`;
      for (const f of viejas) {
        fuera.add(f);
        f.reemplazadaPor = plan.archivos[archivos[archivos.length - 1]].nombre;
        const k = `${archivos[archivos.length - 1]}|${f.nArchivo}`;
        if (!detalle.has(k)) detalle.set(k, { nueva: archivos[archivos.length - 1], vieja: f.nArchivo, xs: [] });
        detalle.get(k).xs.push(`legajo ${f.legajo}, concepto ${f.concepto} (decía ${valorTxt(f)}; vale ${nuevas.map(valorTxt).join(' + ')})`);
      }
    }
  }
  if (fuera.size) {
    plan.reemplazadas = plan.filas.filter(f => fuera.has(f));
    plan.filas = plan.filas.filter(f => !fuera.has(f));
  }
  for (const { nueva, vieja, xs } of detalle.values()) {
    const a = plan.archivos[nueva], z = plan.archivos[vieja];
    const porQue = a.version !== z.version
      ? `versión ${a.version} en el nombre del archivo contra ${z.version ? `versión ${z.version}` : 'un archivo sin número de versión'}`
      : 'mismo número de versión, y está en una carpeta MODIF';
    plan.notasVersiones.push(`Versiones de la planilla (vale la última): ${a.nombre} es más nueva que ${z.nombre} (${porQue}). Cuando la misma novedad —legajo, concepto y mes de imputación— `
      + `está en las dos, vale la de la más nueva y la otra no se cuenta: ${plural(xs.length, 'novedad', 'novedades')} de ${z.nombre} quedaron reemplazadas: ${xs.slice(0, 10).join('; ')}${xs.length > 10 ? ` y ${xs.length - 10} más` : ''}.`);
  }
  for (const { valen, n } of empates.values()) {
    plan.avisos.push({ clave: `planilla-versiones-${valen.join('-')}`, titulo: `Planillas repetidas: ${valen.map(i => plan.archivos[i].nombre).join(' y ')}`, hacer: 'Se sumaron las dos. Fijate cuál vale.',
      texto: `${valen.map(i => plan.archivos[i].nombre).join(' y ')} traen ${plural(n, 'novedad repetida', 'novedades repetidas')} (mismo legajo, concepto y mes) y no se pudo saber cuál es la versión más nueva: `
        + 'tienen el mismo número de versión en el nombre y ninguna, o las dos, están en una carpeta MODIF. Se sumaron las dos; revisar cuál vale.' });
  }
}

/** El patrón de una hoja como lo leería el analista: '^descuento be[bv]idas$' → 'descuento bebidas'. */
const hojaEnCriollo = (patron) => String(patron).replace(/^\^|\$$/g, '').replace(/\[(.)[^\]]*\]/g, '$1');

/**
 * Las hojas del libro con contenido que el formato no lee ni declara como
 * ignoradas. `conTabla`: tienen alguna fila con dos o más celdas y un número
 * (legajo y valor, por ejemplo): pueden ser novedades. `sinTabla`: sólo texto o
 * celdas sueltas; ahí se buscan los pedidos escritos en texto libre.
 */
function hojasSinLeer(wb, formato) {
  const conocidas = [...formato.hojas.map(hd => hd.hoja), ...formato.hojas.map(hd => hd.equivalencia_legajo?.hoja).filter(Boolean), ...(formato.hojas_ignoradas || []).map(x => x.hoja)];
  const conTabla = [], sinTabla = [];
  wb.SheetNames.forEach((hoja, i) => {
    if (conocidas.some(patron => new RegExp(patron).test(normTxt(hoja)))) return;
    const llenas = grilla(wb.Sheets[hoja], base1904De(wb)).map(fila => fila.filter(v => !vacia(v))).filter(fila => fila.length);
    if (!llenas.length) return;
    if (llenas.some(fila => fila.length > 1 && fila.some(v => numero(v) !== null))) conTabla.push({ hoja, filas: llenas.length, oculta: !!wb.Workbook?.Sheets?.[i]?.Hidden });
    else sinTabla.push(hoja);
  });
  return { conTabla, sinTabla };
}

/** Lo que se lee en pantalla de cada aviso: qué quedó afuera, dónde está y qué hacer. */
const columnaSuelta = (hoja, columna, n) => ({ titulo: 'Columnas de la planilla sin concepto de Meta4', hacer: 'Si traen novedades, controlalas a mano.',
  tabla: { columnas: ['Hoja', 'Columna', 'Celdas'], filas: [[hoja, String(columna).slice(0, 50), n]] } });
const legajoIlegible = (filas) => ({ titulo: 'Filas de la planilla con un legajo que no se pudo leer', hacer: 'Corregí el legajo en la planilla y volvé a subirla.',
  tabla: { columnas: ['Hoja', 'Fila', 'Dice'], filas } });

/**
 * Los avisos de lectura como hallazgos de la corrida: uno por cosa que pasó, con todos sus renglones juntos.
 * @returns {{ texto: string, titulo: string, hacer: string, tabla?: object }[]} `texto` es el de `fueraDeLegajo`: nombra
 *   la hoja o el archivo, y no lo que la planilla dice de una persona
 */
function avisosDeLectura(avisos) {
  const por = new Map();
  for (const { texto, titulo = texto, hacer = '', tabla } of avisos) {
    const k = `${titulo}|${hacer}|${tabla?.columnas}`, ya = por.get(k);
    if (ya?.tabla) ya.tabla.filas.push(...tabla.filas);
    else if (!ya) por.set(k, { titulo, hacer, ...(tabla ? { tabla: { columnas: tabla.columnas, filas: [...tabla.filas] } } : {}) });
  }
  return [...por.values()].map(a => {
    const deHoja = a.tabla?.columnas.indexOf('Hoja') ?? -1, conFilas = a.tabla?.columnas.join() === 'Hoja,Filas' && a.tabla.filas.every(x => typeof x[1] === 'number');
    const donde = deHoja < 0 ? [] : [...new Set(a.tabla.filas.map(x => (conFilas ? `${x[0]} (${plural(x[1], 'fila', 'filas')})` : x[deHoja])))];
    return { ...a, texto: `${a.titulo}${donde.length ? `: ${donde.join(', ')}` : ''}` };
  });
}
/** Suma los avisos de lectura a `fueraDeLegajo` y devuelve cómo se muestra cada uno. */
function sumarAvisosDeLectura(plan, fueraDeLegajo, hacer) {
  const xs = avisosDeLectura(plan.avisos);
  fueraDeLegajo.push(...xs.map(a => a.texto));
  return Object.fromEntries(xs.map(({ texto, ...a }) => [texto, { ...a, ...(hacer ? { hacer } : {}) }]));
}

/** Los cambios de ficha que no se pudieron comparar, con el porqué de cada uno. */
function avisoDeFichas(sinComparar) {
  if (!sinComparar.length) return [];
  const viejo = sinComparar.some(x => /^el paquete no trae (los|las)/.test(x[3]));
  return [{ clave: 'planilla-fichas', titulo: 'Cambios de ficha sin comparar', hacer: viejo ? 'Pedí el paquete de nuevo: el de ahora los trae.' : 'Fijate que estén en la ficha de Meta4.',
    tabla: { columnas: ['Legajo', 'Novedad', 'Nuevo', 'Por qué'], filas: sinComparar },
    texto: `${plural(sinComparar.length, 'cambio de ficha', 'cambios de ficha')} de la planilla sin comparar: ${[...new Set(sinComparar.map(x => x[3]))].join('; ')}.` }];
}

const mismosBytes = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

/** El mes que la planilla dice de sí misma contra el período de la corrida. Lo que no coincide sale como aviso; devuelve lo que va a la nota. */
function notaDelMes(meses, periodo, nombre, aviso) {
  let notaMes = '';
  if (!meses.length) notaMes = '; el formato no dice dónde está el mes de la planilla: no se comparó con el período';
  else if (periodo) {
    const esperado = mesTxt(periodo), okMes = [];
    meses.forEach(({ de, leido, meses: ms }, n) => {
      if (!ms.length) {
        aviso(`-mes-${n}`, `${nombre}: no se pudo leer de qué mes es la planilla. El formato dice que el mes está en ${de} y ahí ${leido ? `dice "${leido}"` : 'no hay nada'}. No se pudo comprobar que sea de ${esperado}.`, { titulo: 'No se sabe de qué mes es la planilla', hacer: `Fijate que sea la de ${esperado}.` });
      } else if (ms.length > 1 || ms[0][1] !== periodo[1] || (ms[0][0] !== null && ms[0][0] !== periodo[0])) {
        aviso(`-mes-${n}`, `${nombre}: la planilla dice que es de ${ms.map(mesTxt).join(' y ')} (${de}: "${leido}") y la corrida es de ${esperado}. Revisar que sea la planilla del mes: se comparó igual contra lo cargado en ${esperado}.`, { titulo: `La planilla dice ${ms.map(mesTxt).join(' y ')}`, hacer: `Fijate que sea la de ${esperado}.` });
      } else okMes.push(`${mesTxt(ms[0])} (${de})`);
    });
    if (okMes.length) notaMes = `; mes de la planilla: ${okMes.join(', ')}`;
  }
  return notaMes;
}

/** Suma al plan las novedades de la planilla estándar, y la comprueba contra las del cliente (`originales`). */
function sumarEstandar(plan, estandar, originales, res, periodo) {
  // En la estándar no hay formato que diga qué no es ausencia: vale lo de todos los formatos del cliente.
  const fueraAus = new Set([null, ...res.formatos].flatMap(f => res.valor('no_son_ausencia', f)).map(Number));
  for (const i of fueraAus) plan.noSonAusenciaPedidos.add(i);
  const sinUsar = new Set();
  for (const { arch, nombre, wb, aviso, noSeLeyo } of estandar) {
    let est;
    try { est = leerEstandar(wb); }
    catch (e) {
      if (!(e instanceof NoReconozco)) throw e;
      noSeLeyo(`${nombre}: ${e.message}. No se leyó la planilla estándar.`);
      continue;
    }
    const control = originales.length ? contraElOriginal(est, originales) : null;
    plan.avisos.push(...avisosDeEstandar(est, control, nombre));
    for (const x of control?.sinUsar || []) sinUsar.add(x.nombre);
    if (control) plan.comprobado = [(plan.comprobado?.[0] || 0) + control.comprobadas, (plan.comprobado?.[1] || 0) + est.filas.length + est.sueltas.length];
    const nArchivo = plan.archivos.length;
    for (const novedad of [...est.columnas.values()].map(c => c.ficha)) if (campoDe(novedad)) plan.fichasCubiertas.add(campoDe(novedad).k);
    for (const x of est.filas) {
      if (x.destino === 'ficha') {
        const { pedido, antes } = leerCambio(x.detalle);
        plan.fichas.push({ legajo: x.legajo, novedad: x.novedad, pedido, antes, desde: x.desde, valor: null, texto: `«${pedido || x.detalle}»`, hoja: x.hoja, celda: x.celda, archivo: control?.archivoDe.get(x) || nombre });
        if (campoDe(x.novedad)) plan.fichasCubiertas.add(campoDe(x.novedad).k);
        continue;
      }
      const cuenta = Math.abs(x.valor - x.dato) <= TOL ? '' : `(${x.unidad || 'en la planilla'}, pasado a Meta4)`;
      const f = { legajo: x.legajo, concepto: x.concepto, valor: x.valor, leido: x.dato, texto: null, cuenta, unidad: cuenta ? '' : x.unidad, fecha: null, desde: x.desde, hasta: x.hasta,
        ausencia: x.ausencia && !fueraAus.has(x.concepto), hoja: x.hoja, celda: x.celda, archivo: control?.archivoDe.get(x) || nombre, nArchivo };
      if (x.destino !== 'novedad') { plan.sueldos.push({ ...f, calculado: x.destino === 'calculado' }); continue; }
      if (x.ausencia && !f.ausencia) plan.noSonAusencia.set(x.concepto, (plan.noSonAusencia.get(x.concepto) || 0) + 1);
      // Una novedad que empieza y termina en otro mes se busca en ese mes.
      if (periodo && x.desde && x.hasta && x.desde.slice(0, 7) === x.hasta.slice(0, 7) && x.desde.slice(0, 7) !== `${periodo[0]}-${pad2(periodo[1])}`) f.fecha = x.desde;
      plan.filas.push(f);
      if (f.ausencia && x.desde) plan.fechas.push(f);
    }
    for (const i of est.cubiertos) plan.cubiertos.add(i);
    for (const i of est.cubiertosAus) if (!fueraAus.has(i)) plan.cubiertosAus.add(i);
    plan.archivos.push({ nombre, formato: NOMBRE_ESTANDAR, ...versionDe(nombre, arch), versiones: res.valor('versiones') });
    const notaMes = notaDelMes([mesPlanilla({ donde: 'nombre_archivo' }, nombre, null, null)], periodo, nombre, aviso);
    plan.notas.push(`${nombre} (${NOMBRE_ESTANDAR}): ${plural(est.filas.length, 'fila', 'filas')}${control
      ? `; comprobada contra ${originales.map(o => o.nombre).filter(n => !sinUsar.has(n)).join(' y ')}: ${control.comprobadas} de ${est.filas.length + est.sueltas.length} datos son los de la celda que citan`
        + `${control.declaradas.length ? `; no van a Meta4, según Control de origen: ${lista(control.declaradas, 20)}` : ''}`
      : '; sin comprobar contra la planilla del cliente'}${notaMes}.`);
  }
  // Un pedido en texto libre se busca sólo en lo que escribió el cliente.
  for (const { nombre, wb } of originales.filter(o => !sinUsar.has(o.nombre))) for (const hoja of wb.SheetNames) indexarLibro(plan.indice, nombre, hoja, grilla(wb.Sheets[hoja], base1904De(wb)), null);
}

/** El número de versión del nombre del archivo (sin número = 0), y si está en una carpeta MODIF. */
function versionDe(nombre, arch) {
  const ver = normTxt(sinExtension(nombre)).match(/(?<![a-z0-9])v ?(\d+)(?![a-z0-9])/);
  const carpetas = String(arch.ruta ?? '').split(/[\\/]/).slice(0, -1);
  return { version: ver ? Number(ver[1]) : 0, modif: carpetas.some(c => /^modif/.test(normTxt(c))) };
}

/**
 * Lee las planillas de novedades del cliente según sus formatos, o la planilla
 * estándar (planillaEstandar.js) si vino. Nunca adivina un formato: lo que no se reconoce o no se pudo leer queda en `avisos`.
 *
 * @param {{ nombre: string, bytes: Uint8Array, ruta?: string }[]} archivos - los Excel tal como se soltaron (`ruta`, si se conoce la carpeta)
 * @param {string} clientCode
 * @param {string|null} period - 'AAAA-MM' de la corrida: si la planilla dice de qué mes es y no es ése, sale como aviso
 * @param {{ criterios?: object, tablas?: object }} [opts] - criterios que cargó el analista (por nombre de criterio): ganan a los del formato;
 *   tablas: las tablas del paquete (nombre → filas), para el formato que saca de ahí el legajo de Meta4
 * @returns {object} plan: filas (una por novedad), fechas (filas que sólo dicen desde/hasta), cubiertos, archivos, avisos, notas…
 */
export function leerPlanillas(archivos, clientCode, period = null, { criterios: explicitos = {}, tablas = null } = {}) {
  const plan = {
    esPlan: true, error: null, cliente: null, filas: [], fechas: [], cubiertos: new Set(), cubiertosAus: new Set(), archivos: [],
    avisos: [], notas: [], sinConcepto: [], indice: { filas: [], porNumero: new Map() }, cuentas: [], reemplazadas: [],
    notasVersiones: [], noSonAusencia: new Map(), noSonAusenciaPedidos: new Set(), criterios: null, formatosUsados: [],
    informativasNota: [], tiposCambio: [], sinLeer: [], sueldos: [], fichas: [], fichasCubiertas: new Set(),
  };
  const res = resolverCriterios(clientCode, explicitos);
  plan.criterios = res;
  // Un cliente sin formato se lee sólo con la planilla estándar: antes de decir que no se puede, se mira si vino.
  const sinCriterios = res.error && !res.detalle;
  if (sinCriterios || (res.error && !(archivos || []).length)) { plan.error = res.error; return plan; }
  plan.cliente = res.cliente;
  if (typeof XLSX === 'undefined') { plan.error = '[FALTA: la librería que lee Excel (SheetJS) no está cargada en la página]'; return plan; }
  const periodo = period ? period.split('-').map(Number) : null;
  const vistos = [], libros = [];
  for (const arch of archivos || []) {
    const nombre = String(arch?.nombre ?? arch?.name ?? '');
    const bytes = arch?.bytes instanceof Uint8Array ? arch.bytes : (arch?.bytes ? new Uint8Array(arch.bytes) : null);
    const aviso = (sufijo, txt, corto) => plan.avisos.push({ clave: `planilla-${nombre}${sufijo}`, texto: txt, ...corto });
    const noSeLeyo = (txt) => { plan.sinLeer.push(nombre || 'sin nombre'); aviso('', txt, { titulo: `Planilla sin leer: ${nombre || 'archivo sin nombre'}`, hacer: 'Fijate que sea la planilla del cliente y volvé a subirla.' }); };
    if (!bytes || !bytes.length) { noSeLeyo(`${nombre || 'Un archivo'}: llegó vacío o no se pudo abrir. No se leyó.`); continue; }
    if (vistos.some(b => mismosBytes(b, bytes))) { plan.notas.push(`${nombre} es copia de otra planilla ya leída: no se suma dos veces.`); continue; }
    vistos.push(bytes);
    let wb;
    try { wb = leerLibro(bytes, OPCIONES_LECTURA); }
    catch (e) { noSeLeyo(`${nombre}: no se pudo abrir como Excel (${corto(e?.message, 80) || 'archivo roto o con clave'}). No se leyó.`); continue; }
    libros.push({ arch, nombre, wb, aviso, noSeLeyo });
  }
  // Con una planilla estándar, las demás son las del cliente: no se suman, sirven para comprobarla celda por celda.
  const estandar = libros.filter(x => esEstandar(x.wb));
  if (estandar.length) { sumarEstandar(plan, estandar, libros.filter(x => !estandar.includes(x)), res, periodo); aplicarVersiones(plan, period); return plan; }
  if (res.error) { plan.error = res.error; return plan; }
  for (const { arch, nombre, wb, aviso, noSeLeyo } of libros) {
    const titulos = wb.SheetNames.map(n => `"${n}"`).join(', ');
    let elegido = null;
    const porQueNo = [];
    for (const f of res.formatos) {
      if (f.archivo && !new RegExp(f.archivo).test(normTxt(nombre))) { porQueNo.push(`${f.nombre}: el nombre del archivo no es como "${f.archivo}"`); continue; }
      const faltan = f.hojas.filter(hd => !hd.opcional && hojasDe(wb, hd.hoja).length !== 1).map(hd => hd.hoja);
      if (faltan.length) { porQueNo.push(`${f.nombre}: no tiene (o tiene repetida) la hoja ${faltan.join(', ')}`); continue; }
      elegido = f;
      break;
    }
    if (!elegido) {
      noSeLeyo(`No se reconoce esta planilla: ${nombre} (hojas: ${titulos}). No coincide con ningún formato de ${res.cliente} (${porQueNo.join('; ')}). No se leyó: no se adivina el formato.`);
      continue;
    }
    const leidas = [], avisosHoja = [], eqs = new Map(), meses = [], noEstan = [];
    try {
      if (elegido.mes) meses.push(mesPlanilla(elegido.mes, nombre, null, null));
      for (const hd of elegido.hojas) {
        const hs = hojasDe(wb, hd.hoja);
        if (hs.length !== 1) {                         // sólo puede faltar (o estar repetida) una hoja opcional
          const nombreHoja = hojaEnCriollo(hd.hoja);
          if (hs.length) avisosHoja.push([{ titulo: `Hojas repetidas de ${nombreHoja}: ${hs.join(' y ')}`, hacer: 'Dejá una sola y volvé a subir la planilla.' }, `${nombre}: ${hs.map(x => `"${x}"`).join(' y ')} pueden ser la hoja de ${nombreHoja}. No se leyó ninguna: dejá una sola y volvé a subir la planilla.`]);
          else noEstan.push(nombreHoja);
          continue;
        }
        const hoja = hs[0];
        try {
          const g = grilla(wb.Sheets[hoja], base1904De(wb));
          validarEncabezados(g, hd, hoja);
          let eq = null;
          if (hd.equivalencia_legajo) {
            const e = hd.equivalencia_legajo;
            // la equivalencia sale de una tabla del paquete o de una hoja de la misma planilla
            const k = [e.tabla ?? '', e.hoja ?? '', e.col_clave, e.col_legajo, e.fila_desde ?? 2].join('|');
            if (!eqs.has(k)) eqs.set(k, e.tabla ? equivalenciaTabla(tablas, e) : equivalencia(wb, e));
            eq = eqs.get(k).mapa;
          }
          let d;
          if (hd.tipo === 'ancho') d = leerAncho(g, hd, hoja, eq, res.valor('leer_debajo_del_total', elegido));
          else if (hd.tipo === 'largo') d = leerLargo(g, hd, hoja, eq);
          else throw new NoReconozco(`el formato de la hoja "${hoja}" dice que es de tipo "${hd.tipo}" y sólo vale ancho o largo`);
          d.hoja = hoja;
          if (hd.mes) meses.push(mesPlanilla(hd.mes, nombre, hoja, g));
          leidas.push(d);
        } catch (e) {
          if (!(e instanceof NoReconozco) || !hd.opcional) throw e;
          avisosHoja.push([{ titulo: `Hoja sin leer: ${hoja}`, hacer: 'Controlá sus novedades a mano.' }, `${nombre}, hoja "${hoja}": no se reconoce (${e.message}). Esa hoja no se leyó.`]);
        }
      }
    } catch (e) {
      if (e instanceof NoReconozco) noSeLeyo(`No se reconoce esta planilla: ${nombre} (formato ${elegido.nombre}): ${e.message}. No se leyó: no se adivina el formato.`);
      else noSeLeyo(`${nombre}: el formato "${elegido.nombre}" está incompleto o mal escrito (${corto(e?.message, 120)}). No se leyó.`);
      continue;
    }
    for (const [x, corto] of new Map(avisosHoja.map(([c, x]) => [x, c]))) aviso(`-hoja-${x}`, x, corto);
    // Hojas que ningún patrón del formato tomó: si traen una tabla puede ser una hoja de novedades con otro nombre.
    const { conTabla, sinTabla } = hojasSinLeer(wb, elegido);
    if (conTabla.length) {
      const una = conTabla.length === 1, faltan = [...new Set(noEstan)];
      aviso('-hojas-sin-leer', `${nombre}: ${una ? 'la hoja' : 'las hojas'} ${conTabla.map(x => `"${x.hoja}" (${plural(x.filas, 'fila', 'filas')} con datos${x.oculta ? ', está oculta' : ''})`).join(', ')} `
        + `no se ${una ? 'leyó' : 'leyeron'}: el formato de la planilla no ${una ? 'la contempla' : 'las contempla'}. ${una ? 'Si trae' : 'Si traen'} novedades, no se compararon`
        + `${faltan.length ? `. En esta planilla no está la hoja ${faltan.map(x => `"${x}"`).join(' ni ')}: si es ${una ? 'ésta' : 'una de éstas'} con otro nombre, ponele ese y volvé a subirla` : ''}.`, {
        titulo: `${plural(conTabla.length, 'hoja', 'hojas')} de la planilla sin leer`,
        hacer: `${una ? 'Si trae novedades, controlala' : 'Si traen novedades, controlalas'} a mano.${faltan.length ? ` Falta la hoja ${faltan.join(' y ')}: si es ${una ? 'ésta' : 'una de éstas'}, ponele ese nombre y volvé a subir la planilla.` : ''}`,
        tabla: { columnas: ['Hoja', 'Filas'], filas: conTabla.map(x => [`${x.hoja}${x.oculta ? ' (oculta)' : ''}`, x.filas]) } });
    }
    for (const { choques, donde } of eqs.values()) {
      if (choques.size) aviso('-equivalencia', `${nombre}, ${donde}: ${plural(choques.size, 'número de empleado tiene', 'números de empleado tienen')} dos legajos de Meta4 distintos anotados (${[...choques].sort(porLegajo).join(', ')}); se tomó el último.`, { titulo: `${plural(choques.size, 'número de empleado', 'números de empleado')} con dos legajos de Meta4`, hacer: `Se tomó el último. Fijate cuál vale: ${lista([...choques].sort(porLegajo), 10)}.` });
    }
    // todo el libro, hoja por hoja (también las que no se leen como datos y las
    // ocultas), para poder buscar después un pedido escrito en texto libre
    const valoresLeidos = new Map();
    for (const d of leidas) valoresLeidos.set(d.hoja, new Set([...(valoresLeidos.get(d.hoja) || []), ...d.leidas]));
    for (const hoja of wb.SheetNames) {
      try { indexarLibro(plan.indice, nombre, hoja, grilla(wb.Sheets[hoja], base1904De(wb)), valoresLeidos.get(hoja)); }
      catch { plan.notas.push(`${nombre}, hoja "${hoja}": no se pudo recorrer para buscar pedidos en texto libre.`); }
    }
    const notaMes = notaDelMes(meses, periodo, nombre, aviso);
    // `no_son_ausencia` del formato: conceptos que la planilla trae en columnas
    // de ausencia y no lo son. Dejan de estar marcados como ausencia (el 12 no los
    // mira) y siguen en la lista general (el 10 los compara).
    const fueraAus = new Set(res.valor('no_son_ausencia', elegido).map(Number));
    for (const i of fueraAus) plan.noSonAusenciaPedidos.add(i);
    const nArch = plan.archivos.length;
    const partes = [];
    for (const d of leidas) {
      for (const f of [...d.filas, ...d.fechas]) {
        f.archivo = nombre;
        f.nArchivo = nArch;
        if (f.ausencia && fueraAus.has(f.concepto)) {
          f.ausencia = false;
          plan.noSonAusencia.set(f.concepto, (plan.noSonAusencia.get(f.concepto) || 0) + 1);
        }
      }
      for (const c of d.cuentas) plan.cuentas.push({ archivo: nombre, hoja: d.hoja, ...c });
      if (d.tc?.columnas.length) {
        // hoja con columnas en dólares: con qué tipo de cambio se convirtieron, o por qué no se compararon
        const t = d.tc;
        plan.tiposCambio.push({ ...t, archivo: nombre, hoja: d.hoja });
        if (t.valor === null) {
          aviso(`-${d.hoja}-tipo-de-cambio`, `${nombre}, hoja "${d.hoja}": no se pudo leer el tipo de cambio de ${t.donde} (${t.motivo}). Las columnas en dólares no se compararon: `
            + `${t.columnas.map(x => `${x.letra} "${x.titulo}" (concepto ${x.concepto})`).join('; ')}; tienen ${plural(t.celdas, 'celda', 'celdas')} con dato. [FALTA: el tipo de cambio en esa celda de la planilla]`, { titulo: 'Columnas en dólares sin comparar', hacer: `Falta el tipo de cambio en ${t.donde}. Completalo y volvé a subir la planilla.`,
              tabla: { columnas: ['Hoja', 'Columna'], filas: t.columnas.map(x => [d.hoja, x.titulo || x.letra]) } });
        }
      }
      for (const x of d.informativasNota) plan.informativasNota.push({ archivo: nombre, hoja: d.hoja, ...x });
      plan.filas.push(...d.filas);
      plan.fechas.push(...d.fechas);
      for (const i of d.cubiertos) plan.cubiertos.add(i);
      for (const i of d.cubiertosAus) if (!fueraAus.has(i)) plan.cubiertosAus.add(i);
      const st = d.st;
      partes.push(`hoja "${d.hoja}": ${plural(st.filas, 'fila de datos', 'filas de datos')}, ${plural(d.filas.length, 'novedad', 'novedades')}`
        + (d.unaPersona !== null ? ` (planilla de una sola persona: legajo ${d.unaPersona}, leído de una celda fija; cubre sólo las novedades de ese legajo`
          + `${d.debajoTabla.length ? `; ${plural(d.debajoTabla.length, 'fila', 'filas')} con algo escrito debajo de la tabla que no se ${d.debajoTabla.length === 1 ? 'lee' : 'leen'} (filas ${lista(d.debajoTabla, 12)})` : ''})` : '')
        + (d.debajo.length ? `, ${plural(d.debajo.length, 'fila', 'filas')} con novedades debajo del total de la planilla, que se leen igual (filas ${lista(d.debajo, 12)})` : '')
        + (d.debajoNo.length ? `, ${plural(d.debajoNo.length, 'fila', 'filas')} con novedades debajo del total de la planilla que NO se leyeron porque el cliente tiene cargado que no se leen (filas ${lista(d.debajoNo, 12)})` : '')
        + (d.fechas.length ? `, ${plural(d.fechas.length, 'fila', 'filas')} con desde/hasta` : '')
        + (st.totales ? `, ${plural(st.totales, 'subtotal o total salteado', 'subtotales o totales salteados')}` : '')
        + (st.encabezadosRepetidos ? `, ${plural(st.encabezadosRepetidos, 'encabezado repetido salteado', 'encabezados repetidos salteados')}` : '')
        + (d.sinLegajo.length ? `, filas con números y sin legajo que no se leen (totales sin rótulo o notas): ${lista(d.sinLegajo, 12)}` : ''));
      if (d.debajoNo.length) plan.debajoNoLeidas = (plan.debajoNoLeidas || 0) + d.debajoNo.length;
      for (const [lt, fs] of [...d.raros].sort((a, b) => a[0].localeCompare(b[0]))) {
        aviso(`-${d.hoja}-${lt}`, `${nombre}, hoja "${d.hoja}", columna ${lt}: ${plural(fs.length, 'celda que no se pudo', 'celdas que no se pudieron')} leer (vacías o con un texto que el formato no contempla), filas ${lista(fs, 10)}. Esas novedades no se compararon.`,
          { titulo: 'Celdas de la planilla sin leer', hacer: 'Corregilas en la planilla y volvé a subirla, o controlalas a mano.', tabla: { columnas: ['Hoja', 'Columna', 'Filas'], filas: [[d.hoja, lt, lista(fs, 10)]] } });
      }
      if (d.sinEquiv.size) {
        aviso(`-${d.hoja}-sin-legajo`, `${nombre}, hoja "${d.hoja}": ${plural(d.sinEquiv.size, 'número de empleado del cliente', 'números de empleado del cliente')} con novedades y sin legajo de Meta4 en la tabla de equivalencia `
          + `(${[...d.sinEquiv].sort((a, b) => a[1] - b[1]).map(([k, v]) => `${k} en la fila ${v}`).join(', ')}). [FALTA: el legajo de Meta4 de esos empleados]`,
          { titulo: 'Empleados de la planilla sin legajo de Meta4', hacer: 'Agregalos a la tabla de equivalencia y volvé a subir la planilla.', tabla: { columnas: ['Empleado', 'Hoja', 'Fila'], filas: [...d.sinEquiv].sort((a, b) => a[1] - b[1]).map(([k, v]) => [k, d.hoja, v]) } });
      }
      if (d.sinLegajoNovedad.length) {
        const n = d.sinLegajoNovedad.length;
        aviso(`-${d.hoja}-novedad-sin-legajo`, `${nombre}, hoja "${d.hoja}": ${plural(n, 'fila trae una novedad y tiene', 'filas traen una novedad y tienen')} el legajo vacío (${n === 1 ? 'fila' : 'filas'} ${lista(d.sinLegajoNovedad, 15)}). `
          + `${n === 1 ? 'Esa novedad no se comparó' : 'Esas novedades no se compararon'}: completá el legajo en la planilla y volvé a subirla.`,
          { titulo: 'Novedades sin legajo', hacer: 'Completá el legajo en la planilla y volvé a subirla.', tabla: { columnas: ['Hoja', 'Filas'], filas: [[d.hoja, lista(d.sinLegajoNovedad, 15)]] } });
      }
      for (const { letra: lt, titulo, n } of d.sinConcepto) {
        plan.sinConcepto.push({ archivo: nombre, hoja: d.hoja, letra: lt, titulo, n });
        if (n && titulo === null) aviso(`-${d.hoja}-${lt}-sin-concepto`, `${nombre}, hoja "${d.hoja}": la columna ${lt} no tiene título ni concepto de Meta4 y tiene ${plural(n, 'celda', 'celdas')} con número en filas de datos: no se comparó.`, columnaSuelta(d.hoja, lt, n));
        else if (n) aviso(`-${d.hoja}-${lt}-sin-concepto`, `${nombre}, hoja "${d.hoja}": la columna ${lt} ("${titulo.slice(0, 50)}") tiene ${plural(n, 'celda', 'celdas')} con dato y no tiene concepto de Meta4: no se comparó.`, columnaSuelta(d.hoja, titulo, n));
      }
      // fila con novedades y un legajo que no se entiende ("39 (baja)"): una por aviso, hasta 10 por hoja
      for (const [fila, txt] of d.ilegibles.slice(0, 10)) {
        aviso(`-${d.hoja}-fila-${fila}-legajo`, `${nombre}: la fila ${fila} de la hoja "${d.hoja}" tiene novedades y no se pudo leer el legajo: "${txt.slice(0, 40)}". Esas novedades no se compararon.`, legajoIlegible([[d.hoja, fila, txt.slice(0, 40)]]));
      }
      if (d.ilegibles.length > 10) {
        aviso(`-${d.hoja}-mas-legajos`, `${nombre}, hoja "${d.hoja}": otras ${d.ilegibles.length - 10} filas con novedades y un legajo que no se pudo leer (filas ${lista(d.ilegibles.slice(10).map(x => x[0]), 15)}). Esas novedades no se compararon.`, legajoIlegible(d.ilegibles.slice(10).map(([fila, txt]) => [d.hoja, fila, txt.slice(0, 40)])));
      }
    }
    const dondeEq = [...eqs.values()].map(e => `legajo de Meta4 tomado de la ${e.donde} (${plural(e.mapa.size, 'equivalencia', 'equivalencias')})`).join('; ');
    plan.archivos.push({ nombre, formato: elegido.nombre, ...versionDe(nombre, arch), versiones: res.valor('versiones', elegido) });
    if (!plan.formatosUsados.includes(elegido)) plan.formatosUsados.push(elegido);
    const sinNovedades = sinTabla.length ? `; ${sinTabla.length === 1 ? 'la hoja' : 'las hojas'} ${sinTabla.map(x => `"${x}"`).join(', ')} no ${sinTabla.length === 1 ? 'se lee' : 'se leen'} como novedades` : '';
    plan.notas.push(`${nombre} (${elegido.nombre}): ${partes.join('; ')}${sinNovedades}${dondeEq ? `; ${dondeEq}` : ''}${notaMes}.`);
  }
  aplicarVersiones(plan, period);
  return plan;
}

// ── El cruce: planilla contra lo cargado ─────────────────────────────────────

const ultimoDia = (period) => {
  const [a, m] = period.split('-').map(Number);
  return `${period}-${pad2(new Date(Date.UTC(a, m, 0)).getUTCDate())}`;
};
const porLegajo = (a, b) => String(a).localeCompare(String(b), 'es', { numeric: true });
/** 'AAAA-MM-DD' → 'DD/MM/AAAA', como lo lee el analista. */
const dmy = (iso) => String(iso).slice(0, 10).split('-').reverse().join('/');
/** El primer día del mes anterior al de `iso`. */
const mesAntes = (iso) => { const [a, m] = iso.split('-').map(Number); return new Date(Date.UTC(a, m - 2, 1)).toISOString().slice(0, 10); };
const CASO_NO_APLICA = 'En la planilla y no cargado: no aplica, el legajo ya era baja';
const conNombre = (p, idc) => `${idc} ${p.nombreConcepto(idc) || '(sin nombre en la tabla de conceptos)'}`;

/** Novedades cargadas en Meta4 (val_incidencia) por legajo y concepto. Un valor ilegible no es cero: se cuenta aparte. */
function cargadoPorPar(p) {
  const out = new Map();
  let ilegibles = 0;
  for (const r of p.tablas.val_incidencia || []) {
    const n = Number(String(r.ID_CONCEPTO ?? '').trim());
    const crudo = String(r.VALOR ?? '').trim();
    const val = crudo === '' ? 0 : numPaquete(crudo);
    if (String(r.ID_CONCEPTO ?? '').trim() === '' || !Number.isFinite(n) || val === null) { ilegibles++; continue; }
    const leg = p.keyFn(r.ID_EMPLEADO), idc = Math.trunc(n);
    const k = `${leg}|${idc}`;
    if (!out.has(k)) out.set(k, { leg, idc, xs: [] });
    out.get(k).xs.push({ ini: fechaPaquete(r.FEC_INICIO), fin: fechaPaquete(r.FEC_FIN), val });
  }
  return { cargado: out, ilegibles };
}

/** Meta4 guarda el sueldo sin centavos, y el retroactivo sale de restar dos sueldos: hasta un peso es redondeo. */
const TOL_SUELDO = 1;

/** El valor de un sueldo de la planilla estándar en Meta4: el que está vigente en la fase de alta el día desde el que rige. */
function valorVigente(p, leg, f) {
  if (!Array.isArray(p.tablas.val_fase_alta)) return { falta: true };
  const xs = p.tablas.val_fase_alta.filter(r => p.keyFn(r.ID_EMPLEADO) === leg && Number(r.ID_CONCEPTO) === f.concepto)
    .map(r => ({ ini: fechaPaquete(r.FEC_INICIO), fin: fechaPaquete(r.FEC_FIN), valor: numPaquete(r.VALOR) }))
    .filter(x => x.ini !== null && x.valor !== null && x.ini <= f.desde && (x.fin === null || x.fin >= f.desde))
    .sort((a, b) => a.ini.localeCompare(b.ini));
  return xs.length ? xs[xs.length - 1] : { valor: null };
}

/** Lo que Meta4 liquidó este mes de un concepto, imputado a los meses del retroactivo. */
function retroactivoLiquidado(p, leg, f, period) {
  if (!Array.isArray(p.tablas.i_acumulado)) return { falta: true };
  const a = f.desde.slice(0, 7), z = (f.hasta || f.desde).slice(0, 7);
  const xs = p.tablas.i_acumulado.filter(r => {
    const mes = String(fechaPaquete(r.FEC_IMPUTACION) || '').slice(0, 7);
    return p.keyFn(r.ID_EMPLEADO) === leg && Number(r.ID_CONCEPTO) === f.concepto && String(fechaPaquete(r.FEC_PAGO) || '').startsWith(period) && mes >= a && mes <= z;
  }).map(r => (String(r.TIPO).trim() === 'D' ? -1 : 1) * (numPaquete(r.IMPORTE) ?? 0));
  return { valor: xs.length ? exacto(xs.reduce((s, x) => s + x, 0)) : null };
}

/** Texto corto con las cargas de Meta4: valor y vigencia de cada una. */
const vigencias = (xs) => [...xs].sort((a, b) => String(a.ini || '').localeCompare(String(b.ini || '')) || a.val - b.val).slice(0, 4)
  .map(x => `${fmtNum(x.val)} con vigencia ${x.ini} a ${x.fin || 'sin fin'}`).join('; ') + (xs.length > 4 ? ` y ${xs.length - 4} más` : '');

/** Texto corto que dice de qué celdas de la planilla sale un valor. */
function origen(fs) {
  const una = (f) => {
    const v = f.valor === null ? f.texto : fmtNum(f.leido) + (f.cuenta ? ` ${f.cuenta} = ${fmtNum(f.valor)}` : '');
    return `${v}${f.unidad && f.valor !== null ? ` ${f.unidad}` : ''} en ${f.archivo}, hoja "${f.hoja}", celda ${f.celda}`
      + `${f.debajoTotal ? ', fila debajo del total de la planilla' : ''}${f.version ? ` [${f.version}]` : ''}`;
  };
  return fs.slice(0, 4).map(una).join('; ') + (fs.length > 4 ? ` y ${fs.length - 4} más` : '');
}

/** Empresa del legajo a una fecha: la fila vigente de su historia, o la última si ninguna está vigente (`_empresa_a_fecha`). */
function empresaAFecha(hist, f) {
  if (!hist?.length) return null;
  const vig = hist.find(x => (!x.inicio || x.inicio <= f) && (!x.fin || x.fin >= f));
  return (vig || hist.reduce((m, x) => (String(x.inicio || '') > String(m.inicio || '') ? x : m))).empresa;
}

/**
 * Compara la planilla contra lo cargado en Meta4, por legajo y concepto
 * (`cruzar_planilla`). Novedad cargada del mes = la que tiene vigencia que toca
 * el mes (el mismo criterio del 09). Con `soloAusencia` mira sólo las filas que
 * el formato marca como ausencia. Con corte por empresa mira sólo los legajos
 * de las empresas de la corrida. `fuera` = conceptos que no se miran.
 * `aparte` = conceptos de ausencia que compara el 12 y por eso no se comparan
 * acá (el 10 con el criterio `ausencias_en_planilla_novedades` en no): sus
 * filas marcadas como ausencia y lo cargado de esos conceptos se cuentan y no
 * se cruzan.
 */
function cruzar(p, period, plan, { soloAusencia = false, prefijo = '', fuera = new Set(), aparte = new Set() } = {}) {
  const ini = `${period}-01`, fin = ultimoDia(period);
  const { cargado, ilegibles } = cargadoPorPar(p);
  const hist = p.histEmpBase || p.histEmp || new Map();
  const conocidos = new Set([...hist.keys()]);
  for (const t of p.todasLasEntradas?.() || []) conocidos.add(t.leg);
  for (const x of cargado.values()) conocidos.add(x.leg);
  for (const tabla of ['empleados', 'fases_alta']) {
    for (const r of p.tablas[tabla] || []) if (String(r.ID_EMPLEADO ?? '').trim()) conocidos.add(p.keyFn(r.ID_EMPLEADO));
  }
  const porNum = new Map();                            // legajo sin ceros → como lo escribe Meta4
  for (const l of [...conocidos].sort()) if (!porNum.has(sinCeros(l))) porNum.set(sinCeros(l), l);
  const multi = p.empresasSel.length > 0 && hist.size > 0;
  const fases = new Map();                             // legajo → fechas de baja de sus fases de alta
  for (const r of p.tablas.fases_alta || []) {
    const l = p.keyFn(r.ID_EMPLEADO);
    if (!fases.has(l)) fases.set(l, []);
    fases.get(l).push(fechaPaquete(r.FEC_BAJA));
  }
  /**
   * Fecha de la última baja del legajo si TODAS sus fases de alta terminaron
   * antes del inicio del período (ya no estaba cuando empezó el mes). `null` si
   * está activo, si la baja es del mes o si no hay dato (sin `fases_alta` no se
   * sabe, y entonces nada sale como "no aplica").
   */
  const fechaBaja = (l) => {
    const fs = fases.get(l);
    return fs?.length && fs.every(x => x !== null && x < ini) ? fs.reduce((m, x) => (x > m ? x : m)) : null;
  };
  /** Aclaración para el hallazgo: el legajo ya estaba de baja antes del mes. */
  const baja = (l) => (fechaBaja(l) ? ` El legajo figura con baja el ${dmy(fechaBaja(l))} en Meta4 (antes del período).` : '');
  /** Criterio de Guille (05/12/2026): la novedad de la planilla de un legajo que ya era baja antes del período no aplica a esta liquidación. */
  const noAplica = (l) => (fechaBaja(l) ? ` No aplica a esta liquidación: el legajo es baja del ${dmy(fechaBaja(l))}.` : '');
  /** Con corte por empresa: el legajo es hoy de una empresa que no es de esta corrida. */
  const ajeno = (l) => multi && !!hist.get(l)?.length && !p.empresasSel.includes(empresaAFecha(hist.get(l), fin));
  /** Con corte por empresa: el legajo no tiene ninguna fila en la historia de empresas. No se cruza y se avisa aparte. */
  const sinEmpresa = (l) => multi && !hist.get(l)?.length;

  const n = new Proxy({}, { get: (o, k) => o[k] || 0 });
  const st = { n, porNum, ajeno, ini, fin, filas: [], legajos: new Set(), comparados: new Set(), noCubiertos: new Map(), ajenos: new Set(),
    pl: new Map(), cm: new Map(), sinEmpresa: new Map(), bajas: new Map(), fueraDeLegajo: [], fichasSinComparar: [], ilegibles, sinInicio: 0, multi, mixtos: new Set() };
  const fila = (legajo, idc, caso, extra, obs, sugerencia = null) => st.filas.push({
    legajo, concepto: idc === null ? '' : conNombre(p, idc), idc, caso, planilla: null, cargado: null, diferencia: null, origen: '',
    alerta: true, sugerencia, obs: `${prefijo}${obs}`, ...extra,
  });

  /** Un sueldo (o su retroactivo) de la planilla estándar contra Meta4. Lleva la fecha en el concepto: puede haber uno por mes. */
  const cruzarSueldo = (f, m4, l) => {
    const nom = conNombre(p, f.concepto), o = origen([f]);
    const desde = f.calculado ? `retroactivo de ${mesTxt(f.desde.split('-').map(Number))}` : `desde el ${dmy(f.desde)}`;
    const x = { concepto: `${nom}, ${desde}`, desde: f.desde, calculado: !!f.calculado, planilla: f.valor, origen: o };
    if (m4.valor === null) {
      n.noCargado++;
      const yaBaja = fechaBaja(l);
      if (yaBaja) { n.noCargadoBaja++; st.bajas.set(l, yaBaja); }
      const caso = yaBaja ? CASO_NO_APLICA : f.calculado ? 'En la planilla y no liquidado' : 'En la planilla y no cargado';
      fila(l, f.concepto, caso, x, `${f.calculado ? 'En la planilla y no liquidado' : 'En la planilla y no cargado en Meta4'}: ${nom}, ${desde} (${o}).${noAplica(l)}`, yaBaja ? 'explicado' : null);
      return;
    }
    const dif = exacto(m4.valor - f.valor);
    if (Math.abs(dif) > TOL_SUELDO) {
      n.otroValor++;
      fila(l, f.concepto, f.calculado ? 'Liquidado con otro valor' : 'Cargado con otro valor', { ...x, cargado: m4.valor, diferencia: dif },
        `${f.calculado ? 'Liquidado' : 'Cargado'} con otro valor: ${nom}, ${desde}. Planilla ${fmtNum(f.valor)} (${o}); Meta4 ${fmtNum(m4.valor)}${m4.ini ? `, vigente desde el ${dmy(m4.ini)}` : ''}; diferencia ${fmtNum(dif)}.${baja(l)}`);
      return;
    }
    n.iguales++;
    st.filas.push({ legajo: l, ...x, idc: f.concepto, caso: 'Igual', cargado: m4.valor, diferencia: dif, alerta: false, sugerencia: null, obs: '' });
  };

  /** Un cambio de puesto, categoría o convenio que pidió el cliente contra la ficha del legajo: se comparan los nombres. */
  const cruzarFicha = (f, m4, l) => {
    const que = campoDe(f.novedad), o = origen([f]), nom = `Cambio de ${que.que}`;
    const x = { concepto: nom, ficha: que.k, planilla: f.pedido, cargado: m4.ahora || null, origen: o };
    if (m4.esta === 'igual') {
      n.iguales++;
      st.filas.push({ legajo: l, ...x, idc: null, caso: 'Igual', diferencia: null, alerta: false, sugerencia: null, obs: m4.desde ? `En Meta4 rige desde el ${dmy(m4.desde)}.` : '' });
      return;
    }
    const dice = (m4.ahora ? ` En Meta4 ${m4.esta === 'otro' ? 'tiene' : 'sigue'} «${m4.ahora}»${m4.desde ? `, desde el ${dmy(m4.desde)}` : ''}.` : ` En Meta4 no tiene ${que.que} cargado.`)
      + (m4.existe ? '' : ` Ningún código de ${que.que} de Meta4 se llama «${f.pedido}».`);
    if (m4.esta === 'otro') {
      n.otroValor++;
      fila(l, null, 'Cargado con otro valor', x, `Cargado con otro valor: ${nom} (${o}).${dice}${baja(l)}`);
      return;
    }
    n.noCargado++;
    const yaBaja = fechaBaja(l);
    if (yaBaja) { n.noCargadoBaja++; st.bajas.set(l, yaBaja); }
    fila(l, null, yaBaja ? CASO_NO_APLICA : 'En la planilla y no cargado', x, `En la planilla y no cargado en Meta4: ${nom} (${o}).${dice}${noAplica(l)}`, yaBaja ? 'explicado' : null);
  };

  let filas = soloAusencia ? plan.filas.filter(f => f.ausencia) : plan.filas;
  let cubiertos = soloAusencia ? plan.cubiertosAus : plan.cubiertos;
  if (fuera.size) {
    filas = filas.filter(f => !fuera.has(f.concepto));
    cubiertos = new Set([...cubiertos].filter(i => !fuera.has(i)));
  }
  st.cubiertos = cubiertos;
  const otroMes = [];
  for (const f of filas) {
    const l = porNum.get(f.legajo) ?? p.keyFn(f.legajo);
    if (sinEmpresa(l)) { st.sinEmpresa.set(l, (st.sinEmpresa.get(l) || 0) + 1); continue; }
    if (ajeno(l)) { st.ajenos.add(l); n.filasAjenas++; continue; }
    if (aparte.has(f.concepto)) {
      if (f.ausencia) { n.filasAparte++; continue; }   // ausencia de la planilla: se compara en el 12, no acá
      st.mixtos.add(f.concepto);                       // el mismo concepto viene como ausencia en otra hoja: se avisa
    }
    n.filas++;
    if (f.fecha && !(f.fecha >= ini && f.fecha <= fin)) { otroMes.push([l, f]); continue; }   // la planilla dice que la novedad es de otro mes
    const k = `${l}|${f.concepto}`;
    if (!st.pl.has(k)) st.pl.set(k, { l, idc: f.concepto, fs: [] });
    st.pl.get(k).fs.push(f);
  }
  for (const [k, { leg: l, idc, xs }] of cargado) {
    // Sin fecha de inicio no se sabe si la novedad es del mes: se cuenta y se dice.
    st.sinInicio += xs.filter(x => x.ini === null).length;
    // mismo criterio que el 09: la vigencia de la novedad se superpone con el mes
    const m = xs.filter(x => x.ini !== null && x.ini <= fin && (x.fin === null || x.fin >= ini));
    if (!m.length) continue;
    if (sinEmpresa(l)) { n.cargadosSinEmpresa++; continue; }
    if (ajeno(l)) { n.cargadosAjenos++; continue; }
    st.cm.set(k, { l, idc, xs: m });
  }
  const pares = new Map([...st.cm, ...st.pl].map(([k, x]) => [k, { l: x.l, idc: x.idc }]));
  const desconocidos = new Map();
  const suma = (xs, f) => exacto(xs.reduce((s, x) => s + f(x), 0));
  for (const [k, { l, idc }] of [...pares].sort((a, b) => porLegajo(a[1].l, b[1].l) || a[1].idc - b[1].idc)) {
    const fs = st.pl.get(k)?.fs, xs = st.cm.get(k)?.xs;
    const nom = conNombre(p, idc);
    if (!fs) {
      if (aparte.has(idc)) { n.cargadosAparte++; continue; }   // carga de una ausencia sin fila acá: la mira el 12
      if (!cubiertos.has(idc)) { st.noCubiertos.set(idc, (st.noCubiertos.get(idc) || 0) + 1); continue; }   // concepto que la planilla no cubre: es de otra fuente
      const tot = suma(xs, x => x.val);
      if (xs.every(x => x.val === 0)) { n.cargadoEnCero++; continue; }
      st.legajos.add(l);
      // antes de decir que no está en la planilla: buscar en todo el libro una fila
      // que nombre al legajo y al código (un pedido escrito en texto libre)
      const donde = buscarEnLibro(plan, l, idc, [tot, ...xs.map(x => x.val)]);
      if (donde.length) {
        n.sinPlanillaTexto++;
        const refs = donde.slice(0, 3).map(x => `${x.hoja}!${x.fila}${plan.archivos.length > 1 ? ` de ${x.archivo}` : ''}`).join('; ') + (donde.length > 3 ? ` y ${donde.length - 3} filas más` : '');
        fila(l, idc, 'Cargado, con el pedido en texto libre', { cargado: tot, origen: refs },
          `Cargado en Meta4 sin estar en las columnas de novedades de la planilla: ${nom}, ${vigencias(xs)}. Explicado: pedido en texto libre en ${refs} (esa fila de la planilla nombra al legajo y al código ${idc})`
          + `${donde.some(x => x.mismo) ? ', con el mismo importe que lo cargado' : '; el importe cargado no está escrito en esa fila: revisarlo'}.`, 'explicado');
        continue;
      }
      n.sinPlanilla++;
      fila(l, idc, 'Cargado sin estar en la planilla', { cargado: tot }, `Cargado en Meta4 sin estar en la planilla: ${nom}, ${vigencias(xs)}.`);
      continue;
    }
    n.pares++;
    st.legajos.add(l);
    if (!conocidos.has(l)) {
      if (!desconocidos.has(l)) desconocidos.set(l, []);
      desconocidos.get(l).push(idc);
      continue;
    }
    st.comparados.add(l);
    const conValor = fs.filter(f => f.valor !== null);
    const sp = suma(conValor, f => f.valor);
    if (!xs) {
      if (conValor.length && conValor.length === fs.length && sp === 0) { n.enCero++; continue; }   // la planilla dice 0 y no hay nada cargado: coincide
      n.noCargado++;
      // Legajo de baja antes del período: se controla igual y se avisa que no aplica (sale "explicado").
      const yaBaja = fechaBaja(l);
      if (yaBaja) { n.noCargadoBaja++; st.bajas.set(l, yaBaja); }
      fila(l, idc, yaBaja ? CASO_NO_APLICA : 'En la planilla y no cargado', { planilla: conValor.length ? sp : null, origen: origen(fs) },
        `En la planilla y no cargado en Meta4: ${nom} (${origen(fs)}).${noAplica(l)}`, yaBaja ? 'explicado' : null);
      continue;
    }
    const sc = suma(xs, x => x.val);
    if (!conValor.length) {
      // la planilla sólo marca que hay novedad (SI): se compara "hay novedad" contra "hay carga", sin valor
      if (sc === 0) {
        n.otroValor++;
        fila(l, idc, 'Cargado con otro valor', { cargado: sc, origen: origen(fs) }, `Cargado con otro valor: ${nom}. La planilla marca que hay novedad (${origen(fs)}) y lo cargado en Meta4 vale 0 (${vigencias(xs)}).${baja(l)}`);
      } else {
        n.iguales++; n.marcas++;
        st.filas.push({ legajo: l, concepto: nom, idc, caso: 'Igual (la planilla marca la novedad)', planilla: null, cargado: sc, diferencia: null, origen: origen(fs), alerta: false, sugerencia: null, obs: '' });
      }
      continue;
    }
    const dif = exacto(sc - sp);
    if (Math.abs(dif) > TOL) {
      n.otroValor++;
      fila(l, idc, 'Cargado con otro valor', { planilla: sp, cargado: sc, diferencia: dif, origen: origen(fs) },
        `Cargado con otro valor: ${nom}. Planilla ${fmtNum(sp)} (${origen(fs)}); Meta4 ${fmtNum(sc)} (${vigencias(xs)}); diferencia ${fmtNum(dif)}.${baja(l)}`);
    } else {
      n.iguales++;
      st.filas.push({ legajo: l, concepto: nom, idc, caso: 'Igual', planilla: sp, cargado: sc, diferencia: 0, origen: origen(fs), alerta: false, sugerencia: null, obs: '' });
    }
  }
  // Novedades que la planilla manda con fecha de otro mes: no entran en la suma
  // del mes; se busca en Meta4 una carga de ese legajo y concepto vigente a esa
  // fecha y con ese valor.
  for (const [l, f] of otroMes) {
    st.legajos.add(l);
    if (conocidos.has(l)) st.comparados.add(l);
    const xs = (cargado.get(`${l}|${f.concepto}`)?.xs || []).filter(x => x.ini !== null && x.ini <= f.fecha && (x.fin === null || x.fin >= f.fecha));
    if (xs.some(x => f.valor === null || Math.abs(exacto(x.val - f.valor)) <= TOL)) { n.otroMesOk++; continue; }
    n.otroMesMal++;
    fila(l, f.concepto, 'Novedad de otro mes', { planilla: f.valor, cargado: xs.length ? suma(xs, x => x.val) : null, origen: origen([f]) },
      `Novedad de la planilla con fecha de imputación ${f.fecha} (otro mes): ${conNombre(p, f.concepto)} (${origen([f])}). En Meta4 `
      + `${xs.length ? `a esa fecha está cargado ${vigencias(xs)}` : 'no hay nada cargado de ese legajo y concepto vigente a esa fecha'}.`);
  }
  if (!soloAusencia) {
    for (const f of plan.sueldos) {
      const l = porNum.get(f.legajo) ?? p.keyFn(f.legajo);
      if (sinEmpresa(l)) { st.sinEmpresa.set(l, (st.sinEmpresa.get(l) || 0) + 1); continue; }
      if (ajeno(l)) { st.ajenos.add(l); n.filasAjenas++; continue; }
      n.filas++; n.pares++; n.sueldos++;
      st.legajos.add(l);
      if (!conocidos.has(l)) { desconocidos.set(l, [...(desconocidos.get(l) || []), f.concepto]); continue; }
      const m4 = f.calculado ? retroactivoLiquidado(p, l, f, period) : valorVigente(p, l, f);
      if (m4.falta) { n.sueldosSinTabla++; continue; }
      st.comparados.add(l);
      cruzarSueldo(f, m4, l);
    }
    const pedidos = new Set();
    for (const f of plan.fichas) {
      const l = porNum.get(f.legajo) ?? p.keyFn(f.legajo);
      if (sinEmpresa(l)) { st.sinEmpresa.set(l, (st.sinEmpresa.get(l) || 0) + 1); continue; }
      if (ajeno(l)) { st.ajenos.add(l); n.filasAjenas++; continue; }
      const m4 = contraLaFicha(p, f, l, f.desde > fin ? f.desde : fin, mesAntes(ini));
      pedidos.add(`${l}|${campoDe(f.novedad)?.k}`);
      if (m4.falta) { st.fichasSinComparar.push([l, f.novedad, f.texto.slice(1, -1), m4.falta]); continue; }
      n.filas++; n.pares++; n.fichas++;
      st.legajos.add(l);
      if (!conocidos.has(l)) { desconocidos.set(l, [...(desconocidos.get(l) || []), f.novedad.toLowerCase()]); continue; }
      st.comparados.add(l);
      cruzarFicha(f, m4, l);
    }
    for (const c of plan.fichasCubiertas.size ? cambiosDeFicha(p, { desde: ini, hasta: fin }) : []) {
      if (!plan.fichasCubiertas.has(c.campo.k) || pedidos.has(`${c.legajo}|${c.campo.k}`) || sinEmpresa(c.legajo) || ajeno(c.legajo)) continue;
      n.sinPlanilla++;
      st.legajos.add(c.legajo);
      fila(c.legajo, null, 'Cargado sin estar en la planilla', { concepto: `Cambio de ${c.campo.que}`, ficha: c.campo.k, cargado: c.ahora },
        `Cargado en Meta4 sin estar en la planilla: ${c.campo.que} «${c.ahora}» desde el ${dmy(c.desde)}${c.antes ? `; antes, «${c.antes}»` : ''}.`);
    }
  }
  for (const [l, ids] of [...desconocidos].sort((a, b) => porLegajo(a[0], b[0]))) {
    n.desconocidos++;
    fila(l, null, 'Legajo que no está en Meta4', {}, `El legajo está en la planilla (conceptos ${ids.sort(porLegajo).join(', ')}) y no figura en los datos de Meta4 leídos: no se pudo comparar.`);
  }
  return st;
}

/** Lo que el cruce contó y no marcó, para las notas del control (`_notas_cruce`). */
function notasCruce(p, st, conNoCubiertos = true) {
  const { n } = st, notas = [];
  if (st.noCubiertos.size && conNoCubiertos) {
    const xs = [...st.noCubiertos].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
    notas.push('Cargado en Meta4 en conceptos que la planilla no trae en las columnas que se leen (no se marcan; pueden venir de otra fuente o estar en una parte de la planilla que no se lee): '
      + `${xs.slice(0, 20).map(([i, k]) => `${i} ${p.nombreConcepto(i)} (${k})`).join(', ')}${xs.length > 20 ? ` y ${xs.length - 20} conceptos más` : ''}.`);
  }
  if (n.enCero || n.cargadoEnCero) notas.push(`${n.enCero} novedades que la planilla manda en 0 y no están cargadas, y ${n.cargadoEnCero} cargadas en 0 sin planilla: no se marcan.`);
  if (n.otroMesOk || n.otroMesMal) notas.push(`${plural(n.otroMesOk + n.otroMesMal, 'novedad de la planilla trae', 'novedades de la planilla traen')} fecha de imputación de otro mes: no entran en la suma del mes y se buscan en Meta4 por esa fecha y ese valor (${n.otroMesOk} encontradas).`);
  if (st.multi) notas.push(`Con corte por empresa: ${plural(n.filasAjenas, 'fila', 'filas')} de la planilla (${plural(st.ajenos.size, 'legajo', 'legajos')}) y ${plural(n.cargadosAjenos, 'novedad cargada', 'novedades cargadas')} son de legajos de otra empresa: se controlan en la corrida de la suya.`);
  else if (p.empresasSel.length) notas.push('[FALTA: la historia de empresas en el paquete] Se eligió una empresa y sin esa tabla no se sabe de qué empresa es cada legajo: la planilla se cruzó contra todos los legajos del paquete.');
  if (st.sinEmpresa.size || n.cargadosSinEmpresa) {
    notas.push(`${plural(st.sinEmpresa.size, 'legajo', 'legajos')} de la planilla sin empresa en Meta4 (${plural([...st.sinEmpresa.values()].reduce((s, x) => s + x, 0), 'fila', 'filas')} de la planilla); además ${plural(n.cargadosSinEmpresa, 'novedad cargada es', 'novedades cargadas son')} de legajos sin empresa en Meta4. No se cruzan en ninguna corrida y se cuentan aparte.`);
  }
  if (n.noCargadoBaja) {
    const bs = [...st.bajas].sort((a, b) => porLegajo(a[0], b[0]));
    notas.push(`Legajos con baja en Meta4 antes del inicio del período (criterio confirmado por Guille el 05/12/2026; vale para cualquier fila de la planilla, esté o no debajo del total): `
      + `${plural(n.noCargadoBaja, 'novedad de la planilla que no está cargada es', 'novedades de la planilla que no están cargadas son')} de ${plural(bs.length, 'legajo que ya era baja', 'legajos que ya eran baja')} `
      + `(${bs.slice(0, 20).map(([l, f]) => `${l} baja del ${dmy(f)}`).join(', ')}${bs.length > 20 ? ` y ${bs.length - 20} más` : ''}). `
      + 'Se controlan igual y salen con la sugerencia "probablemente explicado" y el texto "no aplica a esta liquidación: el legajo es baja del …". '
      + 'Si para un legajo de baja hay algo cargado con otro valor, sigue para revisar y el texto dice la baja. Un legajo activo (o con baja dentro del mes) sigue para revisar como siempre.');
  }
  if (n.sinPlanillaTexto) notas.push(`${plural(n.sinPlanillaTexto, 'novedad cargada no está', 'novedades cargadas no están')} en las columnas de novedades de la planilla pero el libro las nombra en otra parte (una fila con el legajo y el código del concepto): salen con la sugerencia "probablemente explicado" y la referencia de hoja y fila.`);
  if (st.ilegibles) notas.push(`${plural(st.ilegibles, 'fila', 'filas')} de val_incidencia con el concepto o el valor ilegible quedaron afuera (no se toman como cero).`);
  if (st.sinInicio) notas.push(`${plural(st.sinInicio, 'novedad cargada', 'novedades cargadas')} sin fecha de inicio (vacía o ilegible) quedaron afuera: no se sabe si son del mes.`);
  return notas;
}

// ── Lo común a los dos controles ─────────────────────────────────────────────

const ctxDe = (ctx) => (Array.isArray(ctx) ? { notas: ctx } : (ctx || {}));

/**
 * Los criterios que el analista cargó como parámetro: los de `ctx.params` (por
 * nombre de parámetro) o, si no, los de la capa del cliente del paquete que
 * tengan origen (alguien los escribió). Uno inválido se avisa y no se usa.
 */
function criteriosCargados(p, ctx) {
  const out = {}, avisos = [], motivos = {};
  for (const [nombre, def] of Object.entries(PARAMETROS_PLANILLAS)) {
    let hay = false, valor;
    if (ctx.params && nombre in ctx.params) { hay = true; valor = ctx.params[nombre]; }
    else if (p.parametros?.origen?.[nombre]) { hay = true; valor = p.parametros.valores?.[nombre]; }
    if (!hay) continue;
    if (!criterioValido(def.criterio, valor)) { avisos.push(`Parámetros del cliente: el valor de "${nombre}" no es válido (${JSON.stringify(valor)}); se usa el que trae el formato de la planilla.`); continue; }
    out[def.criterio] = valor;
    motivos[def.criterio] = String(p.parametros?.motivos?.[nombre] || '');
  }
  return { criterios: out, avisos, motivos };
}

/** Lee las planillas (o toma el `plan` ya leído que venga en `archivos` o en `ctx.plan`). */
function planDe(p, period, ctx, archivos) {
  const cargados = criteriosCargados(p, ctx);
  const plan = archivos?.esPlan ? archivos : ctx.plan?.esPlan ? ctx.plan
    : leerPlanillas(archivos, ctx.clientCode ?? ctx.cliente ?? '', period, { criterios: cargados.criterios, tablas: p.tablas });
  return { plan, cargados };
}

/** "Específico del cliente": los criterios que el control usó con un valor distinto del general. */
function parametrosUsados(plan, cargados, criterios) {
  const out = [];
  const res = plan.criterios;
  if (!res?.detalle) return out;
  for (const c of criterios) {
    const donde = CRITERIOS_SOLO_CLIENTE.has(c) ? [null] : (plan.formatosUsados.length ? plan.formatosUsados : [null]);
    for (const f of donde) {
      const d = res.detalle(c, f);
      if (iguales(d.valor, CRITERIOS_DEFAULT[c])) continue;
      const nombre = PARAM_DE_CRITERIO[c];
      const motivo = d.motivo === null ? (cargados.motivos[c] || '') : d.motivo;
      if (!out.some(x => x.nombre === nombre && x.origen === d.origen)) out.push({ nombre, valor: d.valor, motivo, origen: d.origen, empresas: [], aRevisar: d.aRevisar });
    }
  }
  return out;
}

/** El rótulo de la cantidad: si una planilla no se pudo leer, dice cuál falta (D-226). */
const cuantas = (que, plan) => `${que} de la planilla${plan.sinLeer.length ? ` ${sinArchivos(plan.sinLeer, 'del cliente')}` : ''}`;

const noCorrio = (controlId, period, motivo, extra = {}) => ({ error: `Sin controlar: ${motivo}.`, controlId, period, parametrosCliente: [], sinComparables: true, ...extra });

/** Por qué no se puede cruzar (o null): falta la planilla, la tabla, el formato o ninguna planilla se reconoció. */
function motivoNoCorre(p, plan, archivos) {
  if (!archivos?.esPlan && !(archivos || []).length && !plan.archivos.length && !plan.error) return 'no se cargó la planilla de novedades del cliente';
  if (!Array.isArray(p.tablas.val_incidencia)) return 'el paquete no trae las novedades cargadas en Meta4 (val_incidencia)';
  if (plan.error) return plan.error.replace(/\.$/, '');
  if (!plan.archivos.length) return `ninguna planilla de novedades reconocida. ${plan.avisos.map(a => a.texto).join(' ')}`.replace(/\.$/, '');
  return null;
}

const filaAviso = (quien, txt) => ({ legajo: '', quien, concepto: '', idc: null, caso: 'Aviso', planilla: null, cargado: null, diferencia: null, origen: '',
  alerta: false, aviso: true, sugerencia: null, obs: txt });

/** Legajos de la planilla sin empresa en Meta4 (con corte por empresa): un aviso, fuera de la cuenta de legajos. */
function avisoSinEmpresa(st, filas, fueraDeLegajo) {
  if (!st.sinEmpresa.size) return;
  const total = [...st.sinEmpresa.values()].reduce((s, x) => s + x, 0);
  filas.push(filaAviso('Planilla del cliente', `${plural(st.sinEmpresa.size, 'legajo', 'legajos')} de la planilla sin empresa en Meta4 (${[...st.sinEmpresa.keys()].sort(porLegajo).join(', ')}). `
    + `Con corte por empresa no se sabe de cuál es: sus ${plural(total, 'novedad', 'novedades')} de la planilla no se cruzaron en ninguna corrida. [FALTA: la fila del legajo en la historia de empresas de Meta4, o el legajo está mal escrito en la planilla]`));
  fueraDeLegajo.push(`${plural(st.sinEmpresa.size, 'legajo', 'legajos')} de la planilla sin empresa en Meta4, que no se cruzaron`);
}

const alertasDe = (filas) => new Set(filas.filter(f => f.alerta && f.legajo !== '').map(f => f.legajo)).size;

/** ¿El concepto es una vacación? Por el nombre en Meta4, igual que la mitad del paquete del mismo control (`VACACIONES_RE`). */
export const esVacacion = (p, idc) => /vacac/i.test(p.nombreConcepto(idc) || '');

/**
 * Qué conceptos de la planilla compara el 12 (`_ausencias_de_planilla`): los
 * que el formato marca como ausencia, menos las vacaciones cuando el criterio
 * `ausencias_incluyen_vacaciones` dice que no (vacación = por el nombre del
 * concepto en Meta4). Devuelve los que mira el 12 y las vacaciones que quedan
 * afuera de él.
 */
function ausenciasDePlanilla(p, plan) {
  const marcadas = new Set([...plan.cubiertosAus, ...plan.filas.filter(f => f.ausencia).map(f => f.concepto)]);
  const vacaciones = new Set();
  if (!plan.criterios.valor('ausencias_incluyen_vacaciones')) {
    for (const i of new Set([...marcadas, ...plan.fechas.map(f => f.concepto)])) if (esVacacion(p, i)) vacaciones.add(i);
  }
  return { mira: new Set([...marcadas].filter(i => !vacaciones.has(i))), vacaciones };
}
const porNumero = (a, b) => a - b;

// ── 10 Planilla de novedades del cliente contra lo cargado ───────────────────

/**
 * 10: lo que el cliente mandó en su planilla de novedades contra lo CARGADO en
 * Meta4 (val_incidencia), por legajo y concepto. Lo cargado contra lo liquidado
 * lo mira el 09.
 *
 * @param {object} p - el paquete (`armarPaquete`)
 * @param {string} period - 'AAAA-MM'
 * @param {object|string[]} ctx - { clientCode, notas?, params?, plan? } (o sólo las notas de contexto)
 * @param {{ nombre: string, bytes: Uint8Array }[]|object} archivos - los Excel, o un plan ya leído con `leerPlanillas`
 */
export function calcularPlanilla10(p, period, ctx, archivos) {
  const c = ctxDe(ctx);
  const { plan, cargados } = planDe(p, period, c, archivos);
  const motivo = motivoNoCorre(p, plan, archivos);
  if (motivo) return noCorrio(ID_10, period, motivo);
  // Las ausencias de la planilla se comparan sólo en el 12 (Guille, 07/12/2026),
  // salvo que el cliente tenga cargado que también se comparen acá.
  const enLosDos = plan.criterios.valor('ausencias_en_planilla_novedades');
  const aus = ausenciasDePlanilla(p, plan);
  const aparte = enLosDos ? new Set() : aus.mira;
  const st = cruzar(p, period, plan, { aparte });
  const { n } = st;
  const filas = [...st.filas];
  const fueraDeLegajo = [];
  for (const i of [...st.mixtos].sort(porNumero)) {
    filas.push(filaAviso('Planilla del cliente', `El concepto ${conNombre(p, i)} viene en la planilla marcado como ausencia en una hoja y sin marcar en otra: las filas marcadas se compararon en el control de ausencias de la planilla `
      + 'y las demás acá, las dos contra todo lo cargado del concepto, así que una diferencia de este concepto puede no ser real. Revisar cómo está marcado en el formato de la planilla.'));
  }
  if (st.mixtos.size) fueraDeLegajo.push(`${plural(st.mixtos.size, 'concepto marcado', 'conceptos marcados')} como ausencia en una hoja de la planilla y sin marcar en otra (a revisar)`);
  // lo que no se pudo leer o no se reconoce sale como aviso: no se completa con nada
  const avisos = [...plan.avisos, ...avisoDeFichas(st.fichasSinComparar)];
  for (const a of avisos) filas.push({ ...filaAviso('Planilla del cliente', a.texto), general: true });
  const detalleFuera = sumarAvisosDeLectura({ avisos }, fueraDeLegajo);
  if (plan.debajoNoLeidas) fueraDeLegajo.push(`${plural(plan.debajoNoLeidas, 'fila', 'filas')} con novedades debajo del total de la planilla que no se leyeron`);
  avisoSinEmpresa(st, filas, fueraDeLegajo);

  const notas = [...(c.notas || []), ...cargados.avisos];
  notas.push(`Planillas leídas: ${plan.notas.join(' ')}`);
  notas.push('Compara la planilla del cliente contra lo CARGADO en Meta4 (val_incidencia), por legajo y concepto: suma de la planilla contra suma de las novedades con vigencia que toca el mes '
    + `(mismo criterio que el control de novedades cargadas contra liquidadas), con tolerancia de ${fmtNum(TOL)}. Una celda que sólo marca la novedad (SI) se compara como "hay carga", sin valor. `
    + `Lo cargado contra lo liquidado lo mira el otro control. La planilla cubre ${plural([...plan.cubiertos].filter(i => !aparte.has(i)).length, 'concepto', 'conceptos')}; lo cargado sin planilla se marca sólo en ésos.`);
  if (n.sueldos) {
    notas.push(`${plural(n.sueldos, 'sueldo o retroactivo', 'sueldos y retroactivos')} de la planilla estándar: el sueldo se compara contra el cargado en la fase de alta, vigente ese día; el retroactivo, contra lo que Meta4 liquidó en el mes con esa imputación. `
      + `Tolerancia de ${fmtNum(TOL_SUELDO)}: Meta4 guarda el sueldo sin centavos.`);
  }
  if (n.fichas) notas.push(`${plural(n.fichas, 'cambio', 'cambios')} de puesto, categoría o convenio de la planilla estándar: se comparan por nombre contra lo que dice la ficha del legajo en Meta4 al último día del mes.`);
  if (n.sueldosSinTabla) fueraDeLegajo.push(`${plural(n.sueldosSinTabla, 'sueldo o retroactivo', 'sueldos y retroactivos')} sin comparar: el paquete no trae esa tabla`);
  if (enLosDos) {
    notas.push('Las ausencias de la planilla se comparan acá junto con todo lo demás, y además en el control de ausencias de la planilla: una misma diferencia de ausencias sale en los dos (el cliente tiene cargado que se comparen también acá).');
  } else {
    const nombres = (ids) => [...ids].sort(porNumero).map(i => `${i} ${p.nombreConcepto(i) || ''}`.trim()).join(', ');
    notas.push(`${plural(n.filasAparte, 'ausencia de la planilla se controla', 'ausencias de la planilla se controlan')} en el control de ausencias de la planilla, no acá: lo que el formato marca como ausencia${aus.vacaciones.size ? '' : ', vacaciones incluidas,'} `
      + 'se compara sólo ahí (confirmado por Guille el 07/12/2026). Acá no se cruzan ni cuentan como "cargado sin planilla"; '
      + `${plural(n.cargadosAparte, 'novedad cargada', 'novedades cargadas')} de esos conceptos sin fila acá también ${n.cargadosAparte === 1 ? 'la' : 'las'} mira ese control. Conceptos de ausencia de la planilla: ${nombres(aparte) || 'ninguno'}.`);
    if (aus.vacaciones.size) notas.push(`Las vacaciones siguen acá porque el cliente tiene cargado que no cuentan como ausencia de la planilla: ${nombres(aus.vacaciones)}.`);
    if (plan.noSonAusenciaPedidos.size) {
      notas.push(`Siguen acá, aunque la planilla los traiga entre las ausencias, porque están en la lista de conceptos que no son ausencia: ${[...plan.noSonAusenciaPedidos].sort(porNumero).map(i =>
        `${conNombre(p, i)} (${plan.noSonAusencia.get(i) ? `${plural(plan.noSonAusencia.get(i), 'novedad venía marcada', 'novedades venían marcadas')} como ausencia en las planillas leídas` : 'en las planillas leídas no venía marcado como ausencia'})`).join('; ')}.`);
    }
  }
  for (const t of plan.tiposCambio) {
    const cols = t.columnas.map(x => `${x.letra} "${x.titulo.slice(0, 40)}" contra el concepto ${x.concepto} ${p.nombreConcepto(x.concepto) || ''}`.trim()).join('; ');
    if (t.valor !== null) {
      notas.push(`Columnas en dólares de ${t.archivo}: se comparan convirtiendo a pesos con el tipo de cambio que trae la misma planilla, TC ${t.txt} de ${t.donde} (se lee de esa celda en cada corrida, no es un número fijo). `
        + `Valor esperado en pesos = dólares × TC, con la misma tolerancia de ${fmtNum(TOL)}: ${cols}. Confirmado por Guille el 07/12/2026.`);
    } else {
      notas.push(`Columnas en dólares de ${t.archivo}: NO se compararon porque no se pudo leer el tipo de cambio de ${t.donde} (${t.motivo}): ${cols}.`);
    }
  }
  notas.push(...plan.notasVersiones);
  if (plan.cuentas.length) {
    notas.push(`Cuentas específicas del cliente, deducidas de los datos (no salen de una regla escrita; están en el formato de la planilla con cómo se dedujo cada una; ${plan.cuentas.every(x => x.confirmada) ? 'confirmadas por Guille el 05/12/2026: la regla vale para este cliente' : plan.cuentas.some(x => x.confirmada) ? 'las que no dicen "confirmada" se decidieron sin Guille, a revisar' : 'decididas sin Guille, a revisar'}): ${
      plan.cuentas.map(x => `${x.archivo}, hoja "${x.hoja}", columna ${x.letra}${x.titulo ? ` "${x.titulo.slice(0, 40)}"` : ''}: lo de la planilla por ${x.factor} se compara contra el concepto ${x.concepto} ${p.nombreConcepto(x.concepto)}`.trim() + (x.confirmada && !plan.cuentas.every(y => y.confirmada) ? ' (confirmada)' : '')).join('; ')}.`);
  }
  notas.push(...notasCruce(p, st));
  if (plan.sinConcepto.length) {
    const porHoja = new Map();
    for (const x of plan.sinConcepto) {
      const k = `${x.archivo}, hoja "${x.hoja}"`;
      if (!porHoja.has(k)) porHoja.set(k, []);
      porHoja.get(k).push(x.titulo === null ? `${x.letra} sin título (${plural(x.n, 'celda', 'celdas')} con número)` : `${x.letra} "${x.titulo.slice(0, 40)}" (${plural(x.n, 'celda', 'celdas')} con dato)`);
    }
    notas.push(`Columnas de la planilla sin concepto de Meta4 (no se comparan): ${[...porHoja].map(([k, cols]) => `${k}: ${cols.join(', ')}`).join('; ')}.`);
  }
  // columnas informativas que el formato pide contar: son un dato de la nota, no un aviso ni un hallazgo
  const conDato = plan.informativasNota.filter(x => x.n);
  if (conDato.length) {
    notas.push(`Columnas informativas con dato (no son novedades de carga; el porqué está en el formato de la planilla): ${
      conDato.map(x => `${x.archivo}, hoja "${x.hoja.trim()}", columna ${x.letra}: ${x.titulo || 'sin título'}: ${plural(x.n, 'legajo', 'legajos')}, ${x.txt}`).join('; ')}.`);
  }
  notas.push('[FALTA: la planilla de bajas del cliente no se lee] Una novedad cargada a un legajo que sólo figura en la planilla de bajas sale como "cargado sin estar en la planilla".');
  notas.unshift(`${plural(n.filas, 'novedad', 'novedades')} de la planilla (${plural(plan.archivos.length, 'archivo', 'archivos')}) en ${plural(n.pares, 'par', 'pares')} legajo y concepto: `
    + `${n.iguales + n.enCero} iguales a lo cargado en Meta4, ${n.noCargado} no cargados${n.noCargadoBaja ? ` (${n.noCargadoBaja} de legajos que ya eran baja antes del mes: no aplican)` : ''}, ${n.otroValor} con otro valor; ${n.sinPlanilla} cargados sin estar en la planilla`
    + `${n.sinPlanillaTexto ? `; ${n.sinPlanillaTexto} cargados con el pedido en texto libre en la planilla` : ''}`
    + `${n.desconocidos ? `; ${plural(n.desconocidos, 'legajo', 'legajos')} de la planilla que no están en Meta4` : ''}`
    + `${aparte.size ? `; ${plural(n.filasAparte, 'ausencia de la planilla se controla', 'ausencias de la planilla se controlan')} en el control de ausencias de la planilla` : ''}`
    + `${plan.tiposCambio.map(t => (t.valor !== null ? `; columnas en dólares convertidas con TC ${t.txt} de ${t.donde}` : `; columnas en dólares sin comparar: no se pudo leer el TC de ${t.donde}`)).join('')}.`);
  // Planilla sin novedades de las empresas de la corrida (ni una cargada sin planilla, ni un aviso de lectura): no aplica, no es un
  // control sin comparables (Guille, 08/12/2026, Copetro empresa 03). Con novedades que no se pudieron comparar sigue en rojo, y
  // también si quedó algo fuera de la cuenta (filas debajo del total que no se leyeron): ahí no se puede decir que no trae novedades.
  const sinNovedades = n.filas === 0 && !filas.length && !fueraDeLegajo.length;
  const sinComparables = st.comparados.size === 0 && !sinNovedades;
  if (sinComparables) notas.unshift('Ningún legajo de la planilla se pudo comparar contra lo cargado en Meta4: el control no dice nada sobre el mes.');
  return {
    controlId: ID_10, period, filas, notas, fueraDeLegajo, detalleFuera, sinComparables,
    // Contra la planilla que mandó el cliente: que la estándar diga lo mismo es parte de lo que se controló (D-236).
    ...(plan.comprobado ? { comprobado: `${plan.comprobado[0]} de ${plan.comprobado[1]} datos comprobados contra la planilla del cliente` } : {}),
    ...(sinNovedades ? { sinMovimientos: true, sinDato: 'la planilla de este mes no trae novedades de las empresas de esta corrida: no aplica.' } : {}),
    parametrosCliente: parametrosUsados(plan, cargados, ['versiones', 'leer_debajo_del_total', 'ausencias_en_planilla_novedades', 'ausencias_incluyen_vacaciones', 'no_son_ausencia']),
    fichas: [
      { label: cuantas('Novedades', plan), value: n.filas, sub: `${plural(n.pares, 'par', 'pares')} legajo y concepto, ${plural(plan.archivos.length, 'archivo', 'archivos')}` },
      { label: 'Iguales a lo cargado', value: n.iguales + n.enCero },
      { label: 'No cargados', value: n.noCargado, sub: n.noCargadoBaja ? `${n.noCargadoBaja} de legajos que ya eran baja: no aplican` : undefined, tone: n.noCargado ? 'warn' : undefined },
      { label: 'Con otro valor', value: n.otroValor, tone: n.otroValor ? 'warn' : undefined },
      { label: 'Cargados sin planilla', value: n.sinPlanilla, sub: n.sinPlanillaTexto ? `más ${n.sinPlanillaTexto} con el pedido en texto libre` : undefined, tone: n.sinPlanilla ? 'warn' : undefined },
    ],
    legajosAlerta: legajosDeFilas(filas, f => f.alerta && f.legajo !== ''),
    conteos: { evaluados: st.legajos.size, alertas: alertasDe(filas), comparados: st.comparados.size, novedades: n.filas, pares: n.pares, iguales: n.iguales + n.enCero,
      noCargados: n.noCargado, noCargadosBaja: n.noCargadoBaja, otroValor: n.otroValor, sinPlanilla: n.sinPlanilla, textoLibre: n.sinPlanillaTexto, otroMes: n.otroMesOk + n.otroMesMal,
      desconocidos: n.desconocidos, avisosLectura: avisos.length, archivos: plan.archivos.length,
      ausenciasAparte: n.filasAparte, cargadosAparte: n.cargadosAparte, conceptosMixtos: st.mixtos.size },
  };
}

// ── 12 Ausencias de la planilla del cliente contra lo cargado ────────────────

/**
 * 12, mitad cliente: las ausencias que informa la planilla (las columnas o
 * conceptos que el formato marca como ausencia) contra lo cargado en Meta4, con
 * el mismo criterio del 10. Las vacaciones de la planilla cuentan como una
 * ausencia más y, si la planilla trae desde y hasta, las fechas van a la nota
 * sin compararse (salvo que el cliente tenga cargado otra cosa).
 */
export function calcularPlanilla12(p, period, ctx, archivos) {
  const c = ctxDe(ctx);
  const { plan, cargados } = planDe(p, period, c, archivos);
  const motivo = motivoNoCorre(p, plan, archivos);
  if (motivo) return noCorrio(ID_12, period, motivo);
  const res = plan.criterios;
  const pre = '';
  // Si las vacaciones no cuentan como ausencia, no se miran acá (por el nombre del
  // concepto en Meta4); el 10 las sigue comparando.
  const { mira, vacaciones } = ausenciasDePlanilla(p, plan);
  const soloAca = !res.valor('ausencias_en_planilla_novedades');
  const filasVac = new Map();
  for (const f of plan.filas) if (f.ausencia && vacaciones.has(f.concepto)) filasVac.set(f.concepto, (filasVac.get(f.concepto) || 0) + 1);
  const fechas = plan.fechas.filter(f => !vacaciones.has(f.concepto));
  const compararFechas = res.valor('comparar_fechas_ausencia');
  const fechasDato = [];                               // fechas de la planilla que van a la nota sin compararse
  const st = cruzar(p, period, plan, { soloAusencia: true, prefijo: pre, fuera: vacaciones });
  const { n } = st;
  const filas = [...st.filas];
  const hallazgo = (l, idc, caso, extra, obs) => filas.push({ legajo: l, concepto: conNombre(p, idc), idc, caso, planilla: null, cargado: null, diferencia: null, origen: '',
    alerta: true, sugerencia: null, obs, ...extra });
  const ausTabla = new Map();
  for (const r of p.tablas.ausentismos || []) {
    const l = p.keyFn(r.ID_EMPLEADO);
    if (!ausTabla.has(l)) ausTabla.set(l, []);
    ausTabla.get(l).push([fechaPaquete(r.FEC_INICIO), fechaPaquete(r.FEC_FIN)]);
  }
  for (const f of fechas) {
    const l = st.porNum.get(f.legajo) ?? p.keyFn(f.legajo);
    if (st.ajeno(l) || st.sinEmpresa.has(l)) continue;
    n.conFechas++;
    st.legajos.add(l);
    const nom = conNombre(p, f.concepto);
    const rango = `del ${f.desde ?? 'sin fecha'} al ${f.hasta ?? 'sin fecha'}`;
    const donde = `${f.archivo}, hoja "${f.hoja}", fila ${f.celda.replace(/\D/g, '')}`;
    const fs = st.pl.get(`${l}|${f.concepto}`)?.fs;
    if (!fs) {
      n.fechasMal++;
      hallazgo(l, f.concepto, 'Con fechas y sin la novedad en la hoja principal', { planilla: f.valor, origen: donde },
        `${donde} informa ${nom} ${rango}${f.valor !== null ? ` (${fmtNum(f.valor)})` : ''} y la hoja principal de la planilla no trae esa novedad para el legajo.`);
      continue;
    }
    const sp = exacto(fs.reduce((s, x) => s + (x.valor ?? 0), 0));
    if (f.valor !== null && Math.abs(exacto(sp - f.valor)) > TOL) {
      n.fechasMal++;
      hallazgo(l, f.concepto, 'Cantidad distinta entre dos hojas de la planilla', { planilla: sp, diferencia: exacto(sp - f.valor), origen: donde },
        `${donde} informa ${fmtNum(f.valor)} de ${nom} ${rango} y la hoja principal dice ${fmtNum(sp)} (${origen(fs)}).`);
    }
    if (!compararFechas) {
      // la cantidad ya se comparó; las fechas quedan como dato
      fechasDato.push(`legajo ${l}, ${nom}, ${rango}${f.valor !== null ? ` (${fmtNum(f.valor)} ${f.unidad || 'de cantidad'})` : ''}`);
      continue;
    }
    const xs = st.cm.get(`${l}|${f.concepto}`)?.xs;
    if (!xs) continue;                                 // ya salió arriba como "no cargado"
    if (f.desde === null || f.hasta === null) {
      n.fechasMal++;
      hallazgo(l, f.concepto, 'Ausencia sin desde o sin hasta', { origen: donde }, `${donde} informa ${nom} sin desde o sin hasta: las fechas no se compararon.`);
      continue;
    }
    const enTabla = ausTabla.get(l) || [];
    if (xs.some(x => x.ini === f.desde && x.fin === f.hasta) || enTabla.some(a => a[0] === f.desde && a[1] === f.hasta)) { n.fechasOk++; continue; }
    n.fechasMal++;
    const unDia = xs.every(x => x.ini === x.fin);
    const tabla = enTabla.filter(a => (a[0] || st.fin) <= st.fin && (a[1] || st.fin) >= st.ini);
    hallazgo(l, f.concepto, 'Fechas de la ausencia sin confirmar', { origen: donde },
      `${nom}: la planilla informa ${rango} (${donde}). En Meta4 la novedad está cargada como ${vigencias(xs)}${unDia ? ' (un solo día: es la fecha de la novedad, no el período)' : ''}, `
      + `y la tabla de ausentismos ${tabla.length ? `tiene para el legajo en el mes ${tabla.map(a => `${a[0]} a ${a[1] || 'sin fin'}`).join('; ')}` : 'no tiene filas del legajo en el mes'}. Las fechas de la planilla no se pudieron confirmar.`);
  }
  const fueraDeLegajo = [];
  // Los avisos de lectura son los del control de la planilla de novedades: acá salen igual, para que éste tampoco quede verde.
  for (const a of plan.avisos) filas.push({ ...filaAviso('Planilla del cliente', a.texto), general: true });
  const detalleFuera = sumarAvisosDeLectura(plan, fueraDeLegajo, 'Es el mismo aviso del control «Planilla de novedades del cliente contra lo cargado».');
  if (plan.debajoNoLeidas) fueraDeLegajo.push(`${plural(plan.debajoNoLeidas, 'fila', 'filas')} con novedades debajo del total de la planilla que no se leyeron`);
  avisoSinEmpresa(st, filas, fueraDeLegajo);

  const cubiertos = [...plan.cubiertosAus].filter(i => !vacaciones.has(i));
  const notas = [...(c.notas || []), ...cargados.avisos];
  notas.push(`${plural(n.filas, 'ausencia informada', 'ausencias informadas')} en ${plural(n.pares, 'par', 'pares')} legajo y concepto: ${n.iguales + n.enCero} iguales a lo cargado, ${n.noCargado} no cargadas${n.noCargadoBaja ? ` (${n.noCargadoBaja} de legajos que ya eran baja antes del mes: no aplican)` : ''}, ${n.otroValor} con otro valor, `
    + `${n.sinPlanilla} cargadas sin estar en la planilla${n.sinPlanillaTexto ? `; ${n.sinPlanillaTexto} cargadas con el pedido en texto libre en la planilla` : ''}`
    + `${fechas.length && compararFechas ? `; ${n.conFechas} con fechas, ${n.conFechas - n.fechasOk} sin confirmar` : fechas.length ? `; ${n.conFechas} con fechas (no se comparan: van en la nota)` : ''}.`);
  notas.push(`Mira las ausencias que informa la planilla del cliente —las columnas o conceptos que el formato de la planilla marca como ausencia, ${plural(cubiertos.length, 'concepto', 'conceptos')}— contra lo cargado en Meta4 con vigencia que toca el mes, `
    + `con el mismo criterio del control de la planilla de novedades (${soloAca ? 'se comparan sólo acá: el control de la planilla de novedades ya no las cruza; confirmado por Guille el 07/12/2026' : 'esas mismas diferencias salen también ahí'}). `
    + `Archivos: ${plan.archivos.map(a => a.nombre).join('; ')}.`);
  const vacDentro = [...mira].filter(i => esVacacion(p, i)).sort(porNumero);
  if (vacDentro.length) {
    const enPlanilla = new Map();
    for (const f of plan.filas) if (f.ausencia) enPlanilla.set(f.concepto, (enPlanilla.get(f.concepto) || 0) + 1);
    notas.push(`Las vacaciones que informa la planilla se cuentan acá como una ausencia más (confirmado por Guille el 07/12/2026: "mejor que queden en ausentismos"): `
      + `${vacDentro.map(i => `${i} ${p.nombreConcepto(i)} (${plural(enPlanilla.get(i) || 0, 'novedad', 'novedades')} en las planillas leídas)`).join('; ')}. `
      + 'La parte de Meta4 del control de ausencias no cambia: lo cargado contra lo liquidado de vacaciones lo sigue mirando el control de vacaciones.');
  }
  if (vacaciones.size) {
    notas.push(`Las vacaciones no se miran acá (el cliente tiene cargado que no cuentan como ausencia de la planilla): ${[...vacaciones].sort((a, b) => a - b).map(i => `${i} ${p.nombreConcepto(i)} (${plural(filasVac.get(i) || 0, 'novedad', 'novedades')} en las planillas leídas)`).join('; ')}. Se siguen comparando en el control de la planilla de novedades.`);
  }
  if (plan.noSonAusenciaPedidos.size) {
    notas.push(`No se cuentan como ausencia del empleado aunque la planilla los traiga entre las ausencias: ${[...plan.noSonAusenciaPedidos].sort((a, b) => a - b).map(i =>
      `${conNombre(p, i)} (${plan.noSonAusencia.get(i) ? plural(plan.noSonAusencia.get(i), 'novedad', 'novedades') + ' en las planillas leídas' : 'sin novedades marcadas como ausencia en las planillas leídas'})`).join('; ')}. Se siguen comparando en el control de la planilla de novedades.`);
  }
  if (plan.reemplazadas.some(f => f.ausencia)) notas.push(...plan.notasVersiones);
  notas.push(...notasCruce(p, st, false));             // lo que no es ausencia lo mira el 10
  if (fechas.length && compararFechas) {
    notas.push(`${plural(n.conFechas, 'ausencia de la planilla trae', 'ausencias de la planilla traen')} desde y hasta: se comparan contra la vigencia cargada (inicio y fin de la novedad) y contra la tabla de ausentismos; ${n.fechasOk} coinciden.`);
    if (!p.tablas.ausentismos) notas.push('[FALTA: la tabla de ausentismos en el paquete] Las fechas se compararon sólo contra la vigencia de la novedad cargada.');
  } else if (fechas.length) {
    notas.push(`${plural(n.conFechas, 'ausencia de la planilla trae', 'ausencias de la planilla traen')} desde y hasta. Las fechas no se comparan contra Meta4 (confirmado por Guille el 07/12/2026: lo importante es la cantidad); se compara la cantidad. `
      + `Fechas que informa la planilla, como dato: ${fechasDato.join('; ') || 'ninguna de las empresas de esta corrida'}.`);
  }
  if (!cubiertos.length && !n.filas) notas.unshift('El formato de la planilla de este cliente no marca ninguna columna ni concepto como ausencia (o los que marca quedaron afuera por los parámetros): no hay nada que comparar.');
  // Planilla del mes sin ausencias (ni una cargada sin planilla, ni un aviso de lectura): no aplica, no es un control sin comparables
  // (Guille, 07/12/2026). Con ausencias que no se pudieron comparar sigue en rojo, y también si quedó algo fuera de la cuenta (filas
  // debajo del total que no se leyeron): ahí no se puede decir que no trae ausencias.
  const sinAusencias = n.filas === 0 && !filas.length && !fueraDeLegajo.length;
  const sinComparables = st.comparados.size === 0 && !sinAusencias;
  if (sinComparables) notas.unshift('Ninguna ausencia de la planilla se pudo comparar contra lo cargado en Meta4: el control no dice nada sobre el mes.');
  return {
    controlId: ID_12, period, filas, notas, fueraDeLegajo, detalleFuera, sinComparables,
    ...(sinAusencias ? { sinMovimientos: cubiertos.length > 0, sinDato: 'la planilla de este mes no trae ausencias: no aplica.' } : {}),
    parametrosCliente: parametrosUsados(plan, cargados, Object.keys(CRITERIOS_DEFAULT)),
    fichas: [
      { label: cuantas('Ausencias', plan), value: n.filas, sub: `${plural(n.pares, 'par', 'pares')} legajo y concepto` },
      { label: 'Iguales a lo cargado', value: n.iguales + n.enCero },
      { label: 'No cargadas', value: n.noCargado, sub: n.noCargadoBaja ? `${n.noCargadoBaja} de legajos que ya eran baja: no aplican` : undefined, tone: n.noCargado ? 'warn' : undefined },
      { label: 'Con otro valor', value: n.otroValor, tone: n.otroValor ? 'warn' : undefined },
      { label: 'Cargadas sin planilla', value: n.sinPlanilla, tone: n.sinPlanilla ? 'warn' : undefined },
      ...(fechas.length ? [{ label: 'Con desde y hasta', value: n.conFechas, sub: compararFechas ? `${n.conFechas - n.fechasOk} sin confirmar` : 'no se comparan: van en la nota' }] : []),
    ],
    legajosAlerta: legajosDeFilas(filas, f => f.alerta && f.legajo !== ''),
    conteos: { evaluados: st.legajos.size, alertas: alertasDe(filas), comparados: st.comparados.size, ausencias: n.filas, pares: n.pares, iguales: n.iguales + n.enCero,
      noCargados: n.noCargado, noCargadosBaja: n.noCargadoBaja, otroValor: n.otroValor, sinPlanilla: n.sinPlanilla, textoLibre: n.sinPlanillaTexto, conFechas: n.conFechas,
      fechasOk: n.fechasOk, fechasMal: n.fechasMal, vacaciones: vacaciones.size, avisosLectura: plan.avisos.length },
  };
}

// ── Columnas de la planilla y del CSV ────────────────────────────────────────

const escHtml = (str) => String(str ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const colTexto = (key, label, band, extra = {}) => ({ key, label, band, cell: f => escHtml(f[key] || '—'), csv: f => f[key] || '', ...extra });
// Un cambio de puesto no es un número: va el nombre, tal cual (D-241).
const valor = (v) => (typeof v === 'string' ? v : fmtNum(v));
const colImporte = (key, label, band, extra = {}) => ({ key, label, band, num: true, cell: f => escHtml(valor(f[key])), csv: f => (f[key] === null || f[key] === undefined ? '' : valor(f[key])), ...extra });
// Los valores van sin TOTAL: hay días, horas y pesos en la misma columna.
const columnas = ({ legajo, obs, sug }) => [legajo,
  colTexto('concepto', 'Concepto', 'Novedad'),
  colTexto('caso', 'Qué pasó', 'Novedad', { close: true }),
  colImporte('planilla', 'En la planilla', 'Valores', { total: false, sub: 'suma del mes' }),
  colImporte('cargado', 'Cargado en Meta4', 'Valores', { total: false, sub: 'vigente en el mes' }),
  colImporte('diferencia', 'Diferencia', 'Valores', { total: false, sub: 'cargado − planilla', close: true }),
  colTexto('origen', 'Dónde está en la planilla', 'Planilla', { close: true }),
  obs, sug];

/** Por control, las columnas de la planilla de resultados (misma forma que `COLUMNAS_ENTREGABLES`). */
export const COLUMNAS_PLANILLAS = { [ID_10]: columnas, [ID_12]: columnas };
