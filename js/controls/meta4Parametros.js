// meta4Parametros.js — Parámetros por cliente de los controles del paquete Meta4
//
// Criterio de Guille (04/12/2026, spec del importador §5): lo que es la norma va
// en el control para todos; lo que un cliente liquida distinto de la norma o de
// lo habitual es un PARÁMETRO del cliente, que se prende desde la pantalla
// "Paquete Meta4", viaja en el seed y sale marcado en los resultados como
// "específico del cliente", con su motivo.
//
// Es el mismo esquema que `parametros_cliente.json` del script de Python
// (`correr_controles_v3.py`, carpeta de Migraciones): una capa del cliente y,
// encima, una por empresa de la base, que pisa a la del cliente para esa empresa.
// Se guarda en `controlConfigs` con la clave [clientCode + 'm4p_parametros'] y
// la forma `{ cliente: {...}, empresas: { <ID_EMPRESA>: {...} }, motivos: {...} }`
// (D-110).
//
// Los nombres de los parámetros son los del script, a propósito: así el mismo
// archivo de un cliente se lee en los dos lados y una corrida se puede comparar
// contra la otra.

/** Clave del registro en `controlConfigs`. */
export const PARAMETROS_CONFIG_ID = 'm4p_parametros';

/**
 * Los parámetros que usan los controles de la app, con su valor por defecto (el
 * de la norma). `tipo`: 'bool' | 'auto' (true/false/"auto") | 'concepto'
 * (número de concepto o null) | 'porcentaje' (número mayor que 0 y hasta 100) | 'columnas' (lista de nombres de columna) |
 * 'legajos' (lista de legajos, como texto).
 */
/**
 * Parámetros que no salen del navegador de quien los cargó: son legajos (dato de
 * una persona), y el seed es un archivo que se comparte entre analistas y va al
 * repo. Se usan en la corrida de este navegador y se sacan al exportar el seed.
 */
export const PARAMS_SOLO_LOCALES = new Set(['cuenta_sueldo_excepciones']);

/**
 * La config de parámetros tal como viaja en el seed: sin los parámetros que son
 * legajos (`PARAMS_SOLO_LOCALES`), ni en la capa del cliente ni en la de cada
 * empresa, y sin su motivo, que es texto libre sobre esas personas. No modifica
 * `params`.
 */
export function parametrosParaSeed(params) {
  if (!params || typeof params !== 'object') return params || {};
  const limpiar = (capa) => (capa && typeof capa === 'object' && !Array.isArray(capa)
    ? Object.fromEntries(Object.entries(capa).filter(([k]) => !PARAMS_SOLO_LOCALES.has(k)))
    : capa);
  const out = { ...params };
  if ('cliente' in out) out.cliente = limpiar(out.cliente);
  if (out.empresas && typeof out.empresas === 'object') {
    out.empresas = Object.fromEntries(Object.entries(out.empresas).map(([e, capa]) => [e, limpiar(capa)]));
  }
  for (const k of ['motivos', '_motivos']) if (k in out) out[k] = limpiar(out[k]);
  return out;
}

import { PARAMETROS_CONTRIBUCIONES } from './meta4PaqueteContribuciones.js';
import { PARAMETROS_AUSENTISMO } from './meta4PaqueteAusentismo.js';
import { PARAMETROS_PLANILLAS } from './meta4PaquetePlanillas.js';
import { PARAMETROS_HABERES } from './meta4PaqueteHaberes.js';

export const PARAM_DEFS = {
  tope_proporcional_ingreso_baja: {
    default: false, tipo: 'bool', controles: ['m4p_aportes'],
    label: 'Tope de aportes proporcional en el mes de ingreso o de baja',
    ayuda: 'El cliente proporciona el tope de aportes a los días trabajados (mes de 30 días) cuando el legajo entra o sale en el mes.',
  },
  obra_social_en_dos_columnas: {
    default: 'auto', tipo: 'auto', controles: ['m4p_aportes'],
    label: 'Obra social en dos columnas (obra social + fondo ANSSAL)',
    ayuda: 'Sí: suma siempre el aporte ANSSAL a la obra social. No: nunca. Automático: lo decide el control con los datos del mes.',
  },
  cbu_en_numero_de_cuenta: {
    default: false, tipo: 'bool', controles: ['m4p_bancarios'],
    label: 'El CBU está dentro del número de cuenta',
    ayuda: 'El campo CBU viene vacío y el número de cuenta trae 26 caracteres: un cero, el primer bloque del CBU, tres ceros y el segundo bloque.',
  },
  acredita_por_cuil: {
    default: false, tipo: 'bool', controles: ['m4p_bancarios'],
    label: 'El banco acredita por CUIL',
    ayuda: 'Una transferencia sin CBU no es un error de pago: sale un solo aviso, "falta cargar el CBU para migrar", y esos legajos no se cuentan para revisar.',
  },
  cuenta_sueldo_por_numero: {
    default: false, tipo: 'bool', controles: ['m4p_bancarios'],
    label: 'Cuentas sueldo que se acreditan por número de cuenta',
    ayuda: 'Una transferencia sin CBU pero con banco y número de cuenta sale como probablemente explicada.',
  },
  cuenta_sueldo_excepciones: {
    default: [], tipo: 'legajos', controles: ['m4p_bancarios'],
    label: 'Legajos que la cuenta sueldo por número NO explica',
    ayuda: 'Legajos separados por coma, escritos como en la base. Siguen saliendo como probablemente reales aunque esté prendida la cuenta sueldo por número.',
    soloLocal: 'Queda sólo en este navegador: como son legajos, no viaja en el seed exportado. Cada analista que corra el control lo carga en el suyo.',
  },
  banco_maestro_es_pagador: {
    default: false, tipo: 'bool', controles: ['m4p_bancarios'],
    label: 'El banco del maestro es el banco donde se acredita el sueldo',
    ayuda: 'Sí: se cruza el banco cargado en el legajo con los 3 primeros dígitos del CBU. No (por defecto): no se cruza, porque suele ser el banco pagador de la empresa.',
  },
  sin_acreditacion: {
    default: false, tipo: 'bool', controles: ['m4p_acreditacion'],
    label: 'La empresa no acredita por archivo de banco',
    ayuda: 'Sus pagas no se esperan en el archivo de acreditación: el control no las marca como "neto sin acreditación". Se carga en el nivel de la empresa.',
  },
  neto_por_concepto: {
    default: null, tipo: 'concepto', controles: ['m4p_netos', 'm4p_netos_imposibles', 'm4p_bancarios', 'm4p_desglosada', 'm4p_acreditacion'],
    label: 'El neto se paga por otro concepto',
    ayuda: 'Número de concepto que reemplaza al neto 9000 en la variación de netos, en netos imposibles, en datos bancarios, en la línea del neto de la contabilidad desglosada y en la acreditación bancaria. Vacío: el 9000.',
  },
  umbral_neto_pct: {
    default: 10, tipo: 'porcentaje', controles: ['m4p_netos'],
    label: 'Desde qué variación se marca el neto, en %',
    ayuda: 'Variación de netos marca al legajo cuyo neto habitual, o cuyos haberes habituales, cambian más que este porcentaje contra el mes anterior. Un número entre 0 y 100, por ejemplo 15 o 12,5. Vacío: 10 %.',
  },
  concepto_total_jub: {
    default: [], tipo: 'conceptos', controles: ['m4p_aportes', 'm4p_netos'],
    label: 'Conceptos del total de jubilación (mes + SAC)',
    ayuda: 'Números de concepto, separados por coma, que se suman y reemplazan al 6005 en el tope de aportes y en la variación de netos. Vacío: el 6005 y, si la base no lo tiene (AYSA, Ford), 6000 + 6002 + 6003. No usar el 6015: en la liquidación final ya trae el aporte del SAC y se contaría dos veces.',
  },
  concepto_total_ley: {
    default: [], tipo: 'conceptos', controles: ['m4p_aportes', 'm4p_netos'],
    label: 'Conceptos del total de Ley 19.032 (mes + SAC)',
    ayuda: 'Números de concepto, separados por coma, que se suman y reemplazan al 6018 en el tope de aportes y en la variación de netos. Vacío: el 6018 y, si la base no lo tiene (AYSA, Ford), 6010 + 6012 + 6013. No usar el 6017, por lo mismo que el 6015.',
  },
  concepto_total_os: {
    default: [], tipo: 'conceptos', controles: ['m4p_aportes', 'm4p_netos'],
    label: 'Conceptos del total de obra social (mes + SAC)',
    ayuda: 'Números de concepto, separados por coma, que se suman y reemplazan al 6041 en el tope de aportes y en la variación de netos. Vacío: el 6041 y, si la base no lo tiene (AYSA, Ford), 6030 + 6034 + 6035, más el ANSSAL si va aparte. No usar el 6040, por lo mismo que el 6015.',
  },
  columnas_negativas_por_diseno: {
    default: [], tipo: 'columnas', controles: ['m4p_negativos'],
    label: 'Columnas que pueden quedar negativas por diseño',
    ayuda: 'Columnas del acumulado separadas por coma. El control de acumuladores negativos no las marca.',
  },
  ausencias_en_liquidacion: {
    default: false, tipo: 'bool', controles: ['m4p_negativos', 'm4p_ausentismo'],
    label: 'Las ausencias vienen como conceptos de la liquidación',
    ayuda: 'Los conceptos de días no trabajados, ausencia o inasistencia cuentan como ausencia para el presentismo, además de la tabla de ausentismos.',
  },
};

// Los de los controles que viven en su propio módulo (08, 12 y planillas del 10/12): se definen
// junto a su cálculo y entran acá para que la pantalla, el seed y la resolución los traten igual.
Object.assign(PARAM_DEFS, PARAMETROS_CONTRIBUCIONES, PARAMETROS_AUSENTISMO, PARAMETROS_PLANILLAS, PARAMETROS_HABERES);

/** En qué categoría se muestra cada uno, en el orden del mes. Uno nuevo va acá: tests/controlConfigRegistry.test.js frena si falta. */
export const CATEGORIAS_DE_PARAMETROS = [
  ['Planilla del cliente', ['planilla_versiones', 'planilla_leer_debajo_del_total']],
  ['Ausencias', ['ausencias_en_liquidacion', 'no_son_ausencia', 'planilla_ausencias_incluyen_vacaciones', 'planilla_no_son_ausencia',
    'planilla_comparar_fechas_ausencia', 'planilla_ausencias_en_planilla_novedades']],
  ['Neto y haberes', ['neto_por_concepto', 'umbral_neto_pct', 'columnas_negativas_por_diseno', 'conceptos_que_pueden_faltar']],
  ['Aportes y sindicato', ['tope_proporcional_ingreso_baja', 'sindical_convenio_antes_que_sindicato', 'concepto_total_jub', 'concepto_total_ley',
    'concepto_total_os', 'obra_social_en_dos_columnas']],
  ['Banco y acreditación', ['cbu_en_numero_de_cuenta', 'banco_maestro_es_pagador', 'cuenta_sueldo_por_numero', 'cuenta_sueldo_excepciones',
    'acredita_por_cuil', 'sin_acreditacion']],
];

/**
 * Parámetros del script que usan controles que la app todavía no tiene: se
 * guardan tal cual (el archivo del cliente sigue siendo el mismo en los dos
 * lados) y no se avisan como desconocidos. La pantalla no los edita.
 */
export const PARAMS_OTROS_CONTROLES = {
};

const iguales = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** ¿El valor tiene el tipo que espera el parámetro? (`_param_valido` del script). */
export function parametroValido(nombre, valor) {
  const def = PARAM_DEFS[nombre];
  if (!def) return false;
  if (def.tipo === 'auto') return valor === true || valor === false || valor === 'auto';
  if (def.tipo === 'concepto') return valor === null || (Number.isInteger(valor) && valor > 0);
  if (def.tipo === 'porcentaje') return typeof valor === 'number' && valor > 0 && valor <= 100;
  if (def.tipo === 'opcion') return (def.opciones || []).includes(valor);
  if (def.tipo === 'conceptos') return Array.isArray(valor) && valor.every(x => Number.isInteger(x) && x > 0);
  if (def.tipo === 'columnas' || def.tipo === 'legajos') return Array.isArray(valor) && valor.every(x => typeof x === 'string');
  return typeof valor === 'boolean';
}

/**
 * Resuelve los valores efectivos para una corrida: los de por defecto, encima la
 * capa del cliente y encima la de cada empresa elegida (en ese orden, como el
 * script). Un parámetro desconocido o con un valor de tipo inválido se avisa y
 * se usa el de por defecto: nunca frena la corrida, pero tampoco pasa callado.
 *
 * @param {object|null} config - lo guardado: { cliente, empresas, motivos } (acepta `_motivos` del json del script)
 * @param {string[]} [empresas] - las empresas de la corrida
 * @returns {{ valores: object, origen: object, motivos: object, avisos: string[] }}
 */
export function resolverParametros(config, empresas = []) {
  const valores = Object.fromEntries(Object.entries(PARAM_DEFS).map(([k, d]) => [k, Array.isArray(d.default) ? [] : d.default]));
  const origen = {};
  const avisos = [];
  const cfg = config && typeof config === 'object' ? config : {};
  const motivosRaw = cfg.motivos || cfg._motivos || {};
  const motivos = Object.fromEntries(Object.entries(motivosRaw).map(([k, v]) => [k, String(v ?? '')]));
  const capas = [['cliente', cfg.cliente || {}]];
  for (const e of empresas || []) {
    const capa = cfg.empresas?.[e];
    if (capa && typeof capa === 'object') capas.push([`empresa ${e}`, capa]);
  }
  for (const [nombreCapa, capa] of capas) {
    if (typeof capa !== 'object' || Array.isArray(capa)) { avisos.push(`Parámetros del cliente: "${nombreCapa}" no es una lista de parámetros, se ignora.`); continue; }
    for (const [k, v] of Object.entries(capa)) {
      if (k.startsWith('_') || PARAMS_OTROS_CONTROLES[k]) continue;
      if (!PARAM_DEFS[k]) { avisos.push(`Parámetros del cliente: "${k}" (${nombreCapa}) no es un parámetro que conozcan los controles; se ignora.`); continue; }
      if (!parametroValido(k, v)) { avisos.push(`Parámetros del cliente: el valor de "${k}" (${nombreCapa}) no es válido (${JSON.stringify(v)}); se usa el de por defecto.`); continue; }
      valores[k] = Array.isArray(v) ? [...v] : v;
      origen[k] = nombreCapa;
    }
  }
  return { valores, origen, motivos, avisos };
}

/** Parámetros con valor distinto del de por defecto: los que marcan "específico del cliente". */
export function parametrosDistintos(resueltos) {
  if (!resueltos) return [];
  return Object.keys(PARAM_DEFS)
    .filter(k => !iguales(resueltos.valores[k], PARAM_DEFS[k].default))
    .map(k => ({ nombre: k, valor: resueltos.valores[k], motivo: resueltos.motivos[k] || '', origen: resueltos.origen[k] || '' }));
}

/**
 * Lo llama un control cada vez que usa un parámetro (`usar_param` del script):
 * devuelve el valor efectivo y, sólo si es distinto del de por defecto, lo anota
 * en `lista` para que el resultado lo muestre como específico del cliente. Una
 * entrada por parámetro y capa de donde salió (`origen`); `empresa` (la del
 * legajo, null si no tiene) se junta en `empresas`, para decir a qué empresas
 * aplicó.
 */
export function usarParametro(resueltos, nombre, lista, empresa) {
  if (!PARAM_DEFS[nombre]) throw new Error(`parámetro desconocido: ${nombre}`);   // un error de tipeo no pasa callado
  const valor = resueltos ? resueltos.valores[nombre] : PARAM_DEFS[nombre].default;
  if (!iguales(valor, PARAM_DEFS[nombre].default) && lista) {
    const origen = resueltos?.origen?.[nombre] || '';
    let e = lista.find(x => x.nombre === nombre && x.origen === origen);
    if (!e) {
      e = { nombre, valor, motivo: resueltos?.motivos?.[nombre] || '', origen, empresas: [] };
      lista.push(e);
    }
    if (empresa !== undefined) {
      const k = empresa || 'sin empresa';
      if (!e.empresas.includes(k)) { e.empresas.push(k); e.empresas.sort(); }
    }
  }
  return valor;
}

/** A quién aplica una entrada de `parametrosCliente`, en criollo. */
export function textoAplica(pc) {
  if (pc.origen && pc.origen !== 'cliente') return pc.origen;          // 'empresa TF'
  const emps = (pc.empresas || []).filter(e => e !== 'sin empresa');
  return emps.length ? `todo el cliente; en esta corrida, empresa${emps.length === 1 ? '' : 's'} ${emps.join(', ')}` : 'todo el cliente';
}

/** Valor de un parámetro para mostrar en pantalla. */
export function textoValor(valor) {
  if (valor === true) return 'sí';
  if (valor === false) return 'no';
  if (valor === 'auto') return 'automático';
  if (valor === null || valor === undefined) return '—';
  if (Array.isArray(valor)) return valor.length ? valor.join(', ') : 'ninguna';
  return typeof valor === 'number' ? String(valor).replace('.', ',') : String(valor);
}
